#!/usr/bin/env python3
"""
Isolated, bounded AWS ECS Fargate Target-Tracking Autoscaling proof.

Creates a temporary independent Fargate service (`tix-perf-<id>`) in the existing
cluster using the same ECR Node image, 0.25 vCPU / 512 MiB, min=1 max=2,
target tracking CPU 55%, zero exposed ports, zero secrets, and zero DB access.

Runs a wall-clock synchronized synthetic CPU burn (~5.5 min after task boot) to
trigger real Application Auto Scaling scale-out (1 -> 2), then goes idle to
trigger automatic scale-in (2 -> 1). Polls every 30s, exports evidence to
docs/evidence/booking-2000/scale/, and cleans up ONLY the resources it created
in a guaranteed finally block.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

# Read the active API task definition and VPC at execution time.
DEFAULT_PROFILE = "tixflow"
DEFAULT_REGION = "ap-southeast-1"
DEFAULT_CLUSTER = "tixflow72"
DEFAULT_OUT_DIR = "docs/evidence/booking-2000/scale"

# Safety & timing bounds
HARD_DEADLINE_SECONDS = 32 * 60  # 32 minutes from service launch
POLL_INTERVAL_SECONDS = 30
TARGET_CPU_PERCENT = 55.0
SCALE_OUT_COOLDOWN = 45
SCALE_IN_COOLDOWN = 180
MIN_CAPACITY = 1
MAX_CAPACITY = 2
BURN_OFFSET_SECONDS = 390  # 6.5 min from service launch (~5.5 min active burn after task boot)


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso_utc(ts: dt.datetime | None = None) -> str:
    return (ts or utc_now()).strftime("%Y-%m-%dT%H:%M:%SZ")


def aws_cli(
    args: list[str],
    profile: str,
    region: str,
    expect_json: bool = True,
    check: bool = True,
) -> Any:
    cmd = ["aws", *args, "--profile", profile, "--region", region]
    if expect_json:
        cmd.extend(["--output", "json"])
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if check and proc.returncode != 0:
        raise RuntimeError(
            f"AWS CLI failed (rc={proc.returncode}): {' '.join(args[:3])}\n"
            f"stderr: {proc.stderr.strip()}"
        )
    if not expect_json:
        return proc.returncode, proc.stdout.strip(), proc.stderr.strip()
    if proc.returncode != 0:
        return None
    out = proc.stdout.strip()
    return json.loads(out) if out else {}


def build_node_workload(burn_until_epoch_ms: int) -> str:
    # Bounded synthetic CPU burn until burn_until_epoch_ms, then idle.
    # No ports, no network calls, no secrets, clean SIGTERM exit.
    return (
        "const crypto=require('crypto');"
        f"const burnUntil={burn_until_epoch_ms};"
        "let stopping=false;"
        "const stop=()=>{stopping=true;console.log(JSON.stringify({ts:new Date().toISOString(),event:'sigterm'}));process.exit(0);};"
        "process.on('SIGTERM',stop);process.on('SIGINT',stop);"
        "console.log(JSON.stringify({ts:new Date().toISOString(),event:'start',burnUntil:new Date(burnUntil).toISOString()}));"
        "let loggedIdle=false;"
        "function tick(){"
        "  if(stopping)return;"
        "  if(Date.now()<burnUntil){"
        "    const end=Date.now()+220;"
        "    while(Date.now()<end){crypto.pbkdf2Sync('tix-perf','salt',2000,32,'sha256');}"
        "    setTimeout(tick,5);"
        "  }else{"
        "    if(!loggedIdle){loggedIdle=true;console.log(JSON.stringify({ts:new Date().toISOString(),event:'idle_start'}));}"
        "    setTimeout(tick,5000);"
        "  }"
        "}"
        "tick();"
    )


def fetch_cw_cpu_metrics(
    profile: str,
    region: str,
    cluster: str,
    service_name: str,
    start_time: dt.datetime,
    end_time: dt.datetime,
) -> list[dict[str, Any]]:
    data = aws_cli(
        [
            "cloudwatch",
            "get-metric-statistics",
            "--namespace",
            "AWS/ECS",
            "--metric-name",
            "CPUUtilization",
            "--dimensions",
            f"Name=ClusterName,Value={cluster}",
            f"Name=ServiceName,Value={service_name}",
            "--start-time",
            iso_utc(start_time),
            "--end-time",
            iso_utc(end_time),
            "--period",
            "60",
            "--statistics",
            "Average",
            "Maximum",
        ],
        profile=profile,
        region=region,
        check=False,
    )
    if not data:
        return []
    dps = data.get("Datapoints", [])
    dps.sort(key=lambda d: d.get("Timestamp", ""))
    return dps


def fetch_alarm_states(
    profile: str, region: str, alarm_names: list[str]
) -> dict[str, dict[str, Any]]:
    if not alarm_names:
        return {}
    data = aws_cli(
        [
            "cloudwatch",
            "describe-alarms",
            "--alarm-names",
            *alarm_names,
        ],
        profile=profile,
        region=region,
        check=False,
    )
    if not data:
        return {}
    result: dict[str, dict[str, Any]] = {}
    for a in data.get("MetricAlarms", []):
        name = a.get("AlarmName", "")
        key = "high" if "AlarmHigh" in name else ("low" if "AlarmLow" in name else name)
        result[key] = {
            "name": name,
            "state": a.get("StateValue"),
            "threshold": a.get("Threshold"),
            "period": a.get("Period"),
            "evaluationPeriods": a.get("EvaluationPeriods"),
            "reason": a.get("StateReason"),
            "updatedAt": a.get("StateUpdatedTimestamp"),
        }
    return result


def fetch_scaling_activities(
    profile: str, region: str, resource_id: str
) -> list[dict[str, Any]]:
    data = aws_cli(
        [
            "application-autoscaling",
            "describe-scaling-activities",
            "--service-namespace",
            "ecs",
            "--resource-id",
            resource_id,
            "--scalable-dimension",
            "ecs:service:DesiredCount",
        ],
        profile=profile,
        region=region,
        check=False,
    )
    if not data:
        return []
    acts = data.get("ScalingActivities", [])
    acts.sort(key=lambda a: a.get("StartTime", ""))
    return acts


def write_evidence(
    out_dir: Path,
    timeline: list[dict[str, Any]],
    cw_datapoints: list[dict[str, Any]],
    activities: list[dict[str, Any]],
    summary: dict[str, Any],
) -> None:
    # Redact account identifiers in the exported account-specific ARN and image fields.
    def redact(value):
        return json.loads(re.sub(r"(?<![0-9])([0-9]{8})([0-9]{4})(?=[:.])", r"********\2", json.dumps(value)))
    summary, activities = redact(summary), redact(activities)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "scale-timeline.json").write_text(json.dumps(timeline, indent=2) + "\n")
    (out_dir / "cloudwatch-cpu.json").write_text(json.dumps(cw_datapoints, indent=2) + "\n")
    (out_dir / "scaling-activities.json").write_text(json.dumps(activities, indent=2) + "\n")
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")

    fieldnames = [
        "timestamp",
        "elapsed_s",
        "phase",
        "desired",
        "running",
        "pending",
        "latest_cw_cpu_avg",
        "latest_cw_cpu_ts",
        "alarm_high",
        "alarm_low",
        "scaling_activity_count",
    ]
    with (out_dir / "scale-timeline.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in timeline:
            writer.writerow({k: row.get(k) for k in fieldnames})


def main() -> int:
    parser = argparse.ArgumentParser(description="Isolated ECS Fargate target-tracking scale test")
    parser.add_argument("--profile", default=DEFAULT_PROFILE)
    parser.add_argument("--region", default=DEFAULT_REGION)
    parser.add_argument("--cluster", default=DEFAULT_CLUSTER)
    parser.add_argument("--go", action="store_true", help="Launch the temporary AWS service")
    parser.add_argument("--expected-account", default=os.getenv("EXPECTED_ACCOUNT"))
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    parser.add_argument("--burn-offset-s", type=int, default=BURN_OFFSET_SECONDS)
    parser.add_argument("--deadline-s", type=int, default=HARD_DEADLINE_SECONDS)
    parser.add_argument("--poll-s", type=int, default=POLL_INTERVAL_SECONDS)
    args = parser.parse_args()

    if not args.go or not args.expected_account:
        parser.error("Set EXPECTED_ACCOUNT and pass --go to create temporary resources.")
    if not (0 < args.burn_offset_s <= BURN_OFFSET_SECONDS and
            args.burn_offset_s < args.deadline_s <= HARD_DEADLINE_SECONDS and args.poll_s >= 15):
        parser.error("Invalid timing bounds")
    def read(*command):
        return aws_cli(list(command), profile=args.profile, region=args.region)
    identity = read("sts", "get-caller-identity")
    if identity["Account"] != args.expected_account:
        parser.error("Unexpected AWS account")
    svc = read("ecs", "describe-services", "--cluster", args.cluster, "--services", "api")["services"][0]
    args.subnets = svc["networkConfiguration"]["awsvpcConfiguration"]["subnets"]
    subnets = read("ec2", "describe-subnets", "--subnet-ids", *args.subnets)["Subnets"]
    args.vpc_id, = {row["VpcId"] for row in subnets}
    task = read("ecs", "describe-task-definition", "--task-definition", svc["taskDefinition"])["taskDefinition"]
    args.image = next(c["image"] for c in task["containerDefinitions"] if c["name"] == "api")
    args.execution_role = task["executionRoleArn"]
    if not args.image.startswith(f"{args.expected_account}.dkr.ecr.{args.region}.amazonaws.com/"):
        parser.error("Expected a private ECR image in the verified AWS account")
    if Path(args.out_dir).exists() and any(Path(args.out_dir).iterdir()):
        parser.error("Use a new --out-dir to preserve the previous measurement")
    suffix = secrets.token_hex(3)
    name = f"tix-perf-{suffix}"
    resource_id = f"service/{args.cluster}/{name}"
    log_group = f"/ecs/{name}"
    out_dir = Path(args.out_dir)

    created: dict[str, Any] = {
        "name": name,
        "log_group": None,
        "security_group_id": None,
        "task_definition_arn": None,
        "service_name": None,
        "scalable_target": None,
        "scaling_policy_name": None,
        "alarm_names": [],
    }

    timeline: list[dict[str, Any]] = []
    cw_datapoints: list[dict[str, Any]] = []
    activities: list[dict[str, Any]] = []
    milestones: dict[str, Any] = {
        "script_start_utc": iso_utc(),
        "service_launch_utc": None,
        "burn_until_utc": None,
        "first_task_running_utc": None,
        "scale_out_desired_utc": None,
        "scale_out_running_utc": None,
        "scale_in_desired_utc": None,
        "scale_in_running_utc": None,
        "test_end_utc": None,
    }
    outcome = "initializing"
    error_message: str | None = None
    interrupted = False

    def handle_signal(signum: int, _frame: Any) -> None:
        nonlocal interrupted
        interrupted = True
        print(f"[{iso_utc()}] Received signal {signum}; initiating cleanup...", flush=True)

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    launch_dt: dt.datetime | None = None
    launch_mono: float | None = None
    cleanup_report: dict[str, Any] = {}

    try:
        print(f"[{iso_utc()}] Starting isolated ECS autoscaling proof: {name}", flush=True)

        # 1. Temporary CloudWatch log group (1-day retention, deleted in finally)
        aws_cli(
            ["logs", "create-log-group", "--log-group-name", log_group],
            profile=args.profile,
            region=args.region,
            expect_json=False,
        )
        created["log_group"] = log_group
        aws_cli(
            [
                "logs",
                "put-retention-policy",
                "--log-group-name",
                log_group,
                "--retention-in-days",
                "1",
            ],
            profile=args.profile,
            region=args.region,
            expect_json=False,
        )
        print(f"[{iso_utc()}] Created temp log group: {log_group}", flush=True)

        # 2. Temporary zero-ingress security group (default egress only, deleted in finally)
        sg_resp = aws_cli(
            [
                "ec2",
                "create-security-group",
                "--group-name",
                name,
                "--description",
                "Temporary zero-ingress SG for isolated ECS autoscaling proof",
                "--vpc-id",
                args.vpc_id,
            ],
            profile=args.profile,
            region=args.region,
        )
        sg_id = sg_resp["GroupId"]
        created["security_group_id"] = sg_id
        print(f"[{iso_utc()}] Created temp zero-ingress SG: {sg_id}", flush=True)

        # 3. Register temporary task definition (0.25 vCPU / 512 MiB, no ports, no secrets)
        now_dt = utc_now()
        burn_until_dt = now_dt + dt.timedelta(seconds=args.burn_offset_s)
        burn_until_ms = int(burn_until_dt.timestamp() * 1000)
        milestones["burn_until_utc"] = iso_utc(burn_until_dt)

        container_defs = [
            {
                "name": "perf",
                "image": args.image,
                "essential": True,
                "command": ["node", "-e", build_node_workload(burn_until_ms)],
                "logConfiguration": {
                    "logDriver": "awslogs",
                    "options": {
                        "awslogs-group": log_group,
                        "awslogs-region": args.region,
                        "awslogs-stream-prefix": "perf",
                    },
                },
            }
        ]
        td_resp = aws_cli(
            [
                "ecs",
                "register-task-definition",
                "--family",
                name,
                "--network-mode",
                "awsvpc",
                "--requires-compatibilities",
                "FARGATE",
                "--cpu",
                "256",
                "--memory",
                "512",
                "--execution-role-arn",
                args.execution_role,
                "--container-definitions",
                json.dumps(container_defs),
            ],
            profile=args.profile,
            region=args.region,
        )
        td_arn = td_resp["taskDefinition"]["taskDefinitionArn"]
        created["task_definition_arn"] = td_arn
        print(f"[{iso_utc()}] Registered temp task def: {td_arn}", flush=True)

        # 4. Create temporary independent ECS Fargate service (private subnets, no public IP, no ALB)
        net_cfg = {
            "awsvpcConfiguration": {
                "subnets": args.subnets,
                "securityGroups": [sg_id],
                "assignPublicIp": "DISABLED",
            }
        }
        aws_cli(
            [
                "ecs",
                "create-service",
                "--cluster",
                args.cluster,
                "--service-name",
                name,
                "--task-definition",
                td_arn,
                "--desired-count",
                "1",
                "--launch-type",
                "FARGATE",
                "--platform-version",
                "LATEST",
                "--network-configuration",
                json.dumps(net_cfg),
            ],
            profile=args.profile,
            region=args.region,
        )
        created["service_name"] = name
        launch_dt = utc_now()
        launch_mono = time.monotonic()
        milestones["service_launch_utc"] = iso_utc(launch_dt)
        print(
            f"[{iso_utc()}] Launched temp service {name} "
            f"(burn_until={milestones['burn_until_utc']}, deadline={args.deadline_s}s)",
            flush=True,
        )

        # 5. Register Application Auto Scaling target (min=1, max=2)
        aws_cli(
            [
                "application-autoscaling",
                "register-scalable-target",
                "--service-namespace",
                "ecs",
                "--resource-id",
                resource_id,
                "--scalable-dimension",
                "ecs:service:DesiredCount",
                "--min-capacity",
                str(MIN_CAPACITY),
                "--max-capacity",
                str(MAX_CAPACITY),
            ],
            profile=args.profile,
            region=args.region,
        )
        created["scalable_target"] = resource_id

        # 6. Attach Target Tracking CPU 55% policy (matching prod cooldowns)
        policy_cfg = {
            "TargetValue": TARGET_CPU_PERCENT,
            "PredefinedMetricSpecification": {
                "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
            },
            "ScaleOutCooldown": SCALE_OUT_COOLDOWN,
            "ScaleInCooldown": SCALE_IN_COOLDOWN,
            "DisableScaleIn": False,
        }
        policy_resp = aws_cli(
            [
                "application-autoscaling",
                "put-scaling-policy",
                "--service-namespace",
                "ecs",
                "--resource-id",
                resource_id,
                "--scalable-dimension",
                "ecs:service:DesiredCount",
                "--policy-name",
                name,
                "--policy-type",
                "TargetTrackingScaling",
                "--target-tracking-scaling-policy-configuration",
                json.dumps(policy_cfg),
            ],
            profile=args.profile,
            region=args.region,
        )
        created["scaling_policy_name"] = name
        created["alarm_names"] = [a["AlarmName"] for a in policy_resp.get("Alarms", [])]
        print(
            f"[{iso_utc()}] Attached target-tracking CPU {TARGET_CPU_PERCENT}% policy "
            f"(alarms={len(created['alarm_names'])})",
            flush=True,
        )

        # 7. Poll every 30s until scale-out (1->2) AND scale-in (2->1) complete or deadline reached
        scaled_out = False
        scaled_in = False
        outcome = "running"

        while not interrupted:
            now_dt = utc_now()
            elapsed_s = int(time.monotonic() - launch_mono)
            if elapsed_s >= args.deadline_s:
                outcome = "deadline_reached"
                print(f"[{iso_utc()}] Hard deadline {args.deadline_s}s reached.", flush=True)
                break

            svc_resp = aws_cli(
                [
                    "ecs",
                    "describe-services",
                    "--cluster",
                    args.cluster,
                    "--services",
                    name,
                ],
                profile=args.profile,
                region=args.region,
                check=False,
            )
            svc = (svc_resp or {}).get("services", [{}])[0]
            desired = svc.get("desiredCount", 0)
            running = svc.get("runningCount", 0)
            pending = svc.get("pendingCount", 0)

            cw_datapoints = fetch_cw_cpu_metrics(
                args.profile,
                args.region,
                args.cluster,
                name,
                launch_dt - dt.timedelta(minutes=1),
                now_dt + dt.timedelta(minutes=1),
            )
            latest_dp = cw_datapoints[-1] if cw_datapoints else {}
            latest_cpu = (
                round(latest_dp["Average"], 2) if "Average" in latest_dp else None
            )
            latest_cpu_ts = latest_dp.get("Timestamp")

            alarms = fetch_alarm_states(args.profile, args.region, created["alarm_names"])
            activities = fetch_scaling_activities(args.profile, args.region, resource_id)

            now_iso = iso_utc(now_dt)
            phase = "burn" if now_dt < burn_until_dt else "idle"

            if running >= 1 and milestones["first_task_running_utc"] is None:
                milestones["first_task_running_utc"] = now_iso
            if desired >= 2 and milestones["scale_out_desired_utc"] is None:
                milestones["scale_out_desired_utc"] = now_iso
                scaled_out = True
            if scaled_out and running >= 2 and milestones["scale_out_running_utc"] is None:
                milestones["scale_out_running_utc"] = now_iso
            if scaled_out and desired <= 1 and milestones["scale_in_desired_utc"] is None:
                milestones["scale_in_desired_utc"] = now_iso
                scaled_in = True
            if scaled_in and running <= 1 and pending == 0 and milestones["scale_in_running_utc"] is None:
                milestones["scale_in_running_utc"] = now_iso

            sample = {
                "timestamp": now_iso,
                "elapsed_s": elapsed_s,
                "phase": phase,
                "desired": desired,
                "running": running,
                "pending": pending,
                "latest_cw_cpu_avg": latest_cpu,
                "latest_cw_cpu_ts": latest_cpu_ts,
                "alarm_high": alarms.get("high", {}).get("state"),
                "alarm_low": alarms.get("low", {}).get("state"),
                "scaling_activity_count": len(activities),
            }
            timeline.append(sample)
            print(
                f"[{now_iso}] t+{elapsed_s:4d}s phase={phase:4s} "
                f"desired={desired} running={running} pending={pending} "
                f"cw_cpu={latest_cpu} high={sample['alarm_high']} low={sample['alarm_low']} "
                f"acts={len(activities)}",
                flush=True,
            )

            if milestones["scale_in_running_utc"] is not None:
                outcome = "success_scale_out_and_in"
                print(f"[{now_iso}] Confirmed full scale-out (1->2) and scale-in (2->1)!", flush=True)
                break

            # Sleep in 1s increments so SIGINT/SIGTERM is responsive
            sleep_until = time.monotonic() + args.poll_s
            while time.monotonic() < sleep_until and not interrupted:
                if int(time.monotonic() - launch_mono) >= args.deadline_s:
                    break
                time.sleep(1)

        if interrupted:
            outcome = "interrupted"

    except Exception as exc:
        outcome = "error"
        error_message = str(exc)
        print(f"[{iso_utc()}] ERROR: {error_message}", file=sys.stderr, flush=True)

    finally:
        milestones["test_end_utc"] = iso_utc()
        # Fetch final CloudWatch metrics and scaling activities before cleanup
        if launch_dt is not None and created["service_name"]:
            cw_datapoints = fetch_cw_cpu_metrics(
                args.profile,
                args.region,
                args.cluster,
                name,
                launch_dt - dt.timedelta(minutes=1),
                utc_now() + dt.timedelta(minutes=2),
            )
            activities = fetch_scaling_activities(args.profile, args.region, resource_id)

        print(f"[{iso_utc()}] Starting guaranteed cleanup of temporary resources...", flush=True)

        # Cleanup 1: Scaling policy
        if created["scaling_policy_name"]:
            rc, _, err = aws_cli(
                [
                    "application-autoscaling",
                    "delete-scaling-policy",
                    "--service-namespace",
                    "ecs",
                    "--resource-id",
                    resource_id,
                    "--scalable-dimension",
                    "ecs:service:DesiredCount",
                    "--policy-name",
                    created["scaling_policy_name"],
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            cleanup_report["scaling_policy_deleted"] = (rc == 0)
            if rc != 0:
                cleanup_report["scaling_policy_error"] = err

        # Cleanup 2: Scalable target
        if created["scalable_target"]:
            rc, _, err = aws_cli(
                [
                    "application-autoscaling",
                    "deregister-scalable-target",
                    "--service-namespace",
                    "ecs",
                    "--resource-id",
                    resource_id,
                    "--scalable-dimension",
                    "ecs:service:DesiredCount",
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            cleanup_report["scalable_target_deregistered"] = (rc == 0)
            if rc != 0:
                cleanup_report["scalable_target_error"] = err

        # Cleanup 3: ECS service (scale to 0 + force delete)
        if created["service_name"]:
            aws_cli(
                [
                    "ecs",
                    "update-service",
                    "--cluster",
                    args.cluster,
                    "--service",
                    created["service_name"],
                    "--desired-count",
                    "0",
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            rc, _, err = aws_cli(
                [
                    "ecs",
                    "delete-service",
                    "--cluster",
                    args.cluster,
                    "--service",
                    created["service_name"],
                    "--force",
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            cleanup_report["service_deleted"] = (rc == 0)
            if rc != 0:
                cleanup_report["service_error"] = err

            # Wait up to 90s for tasks to stop & ENIs to detach before SG deletion
            for _ in range(18):
                tasks_resp = aws_cli(
                    [
                        "ecs",
                        "list-tasks",
                        "--cluster",
                        args.cluster,
                        "--service-name",
                        created["service_name"],
                    ],
                    profile=args.profile,
                    region=args.region,
                    check=False,
                )
                if not (tasks_resp or {}).get("taskArns"):
                    break
                time.sleep(5)

        # Cleanup 4: Deregister task definition
        if created["task_definition_arn"]:
            rc, _, err = aws_cli(
                [
                    "ecs",
                    "deregister-task-definition",
                    "--task-definition",
                    created["task_definition_arn"],
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            cleanup_report["task_definition_deregistered"] = (rc == 0)
            if rc != 0:
                cleanup_report["task_definition_error"] = err

        # Cleanup 5: Delete temporary security group (retry while ENI detaches)
        if created["security_group_id"]:
            sg_deleted = False
            last_err = ""
            for _ in range(18):
                rc, _, err = aws_cli(
                    [
                        "ec2",
                        "delete-security-group",
                        "--group-id",
                        created["security_group_id"],
                    ],
                    profile=args.profile,
                    region=args.region,
                    expect_json=False,
                    check=False,
                )
                if rc == 0:
                    sg_deleted = True
                    break
                last_err = err
                time.sleep(5)
            cleanup_report["security_group_deleted"] = sg_deleted
            if not sg_deleted:
                cleanup_report["security_group_error"] = last_err

        # Cleanup 6: Delete temporary log group
        if created["log_group"]:
            rc, _, err = aws_cli(
                [
                    "logs",
                    "delete-log-group",
                    "--log-group-name",
                    created["log_group"],
                ],
                profile=args.profile,
                region=args.region,
                expect_json=False,
                check=False,
            )
            cleanup_report["log_group_deleted"] = (rc == 0)
            if rc != 0:
                cleanup_report["log_group_error"] = err

        # Cleanup verification (read-only confirm)
        svc_check = aws_cli(
            ["ecs", "describe-services", "--cluster", args.cluster, "--services", name],
            profile=args.profile,
            region=args.region,
            check=False,
        )
        svc_status = (svc_check or {}).get("services", [{}])[0].get("status", "ABSENT")
        target_check = aws_cli(
            [
                "application-autoscaling",
                "describe-scalable-targets",
                "--service-namespace",
                "ecs",
                "--resource-ids",
                resource_id,
            ],
            profile=args.profile,
            region=args.region,
            check=False,
        )
        cleanup_report["verified_service_status"] = svc_status
        cleanup_report["verified_remaining_targets"] = len(
            (target_check or {}).get("ScalableTargets", [])
        )
        cleanup_report["cleanup_completed_utc"] = iso_utc()

        # Estimate cost (ap-southeast-1 Fargate Linux x86_64: $0.04656/vCPU-hr + $0.00511/GB-hr)
        total_task_seconds = sum(
            (row.get("running", 0) or 0) * args.poll_s for row in timeline
        )
        task_hours = total_task_seconds / 3600.0
        est_fargate_usd = task_hours * (0.25 * 0.04656 + 0.5 * 0.00511)

        max_cpu = max(
            (d["Average"] for d in cw_datapoints if "Average" in d),
            default=None,
        )
        min_cpu = min(
            (d["Average"] for d in cw_datapoints if "Average" in d),
            default=None,
        )

        summary = {
            "outcome": outcome,
            "error": error_message,
            "service_name": name,
            "cluster": args.cluster,
            "region": args.region,
            "image": args.image,
            "task_size": {"cpu": 256, "memory_mib": 512},
            "scaling_policy": {
                "metric": "ECSServiceAverageCPUUtilization",
                "target_value": TARGET_CPU_PERCENT,
                "min_capacity": MIN_CAPACITY,
                "max_capacity": MAX_CAPACITY,
                "scale_out_cooldown_s": SCALE_OUT_COOLDOWN,
                "scale_in_cooldown_s": SCALE_IN_COOLDOWN,
            },
            "milestones": milestones,
            "observed": {
                "max_desired": max((r["desired"] for r in timeline), default=0),
                "max_running": max((r["running"] for r in timeline), default=0),
                "max_cw_cpu_avg": round(max_cpu, 2) if max_cpu is not None else None,
                "min_cw_cpu_avg": round(min_cpu, 2) if min_cpu is not None else None,
                "cw_datapoints_count": len(cw_datapoints),
                "scaling_activities_count": len(activities),
                "poll_samples_count": len(timeline),
            },
            "estimated_cost_usd": {
                "fargate_compute": round(est_fargate_usd, 5),
                "total_upper_bound": round(est_fargate_usd + 0.01, 4),
            },
            "cleanup": cleanup_report,
        }

        write_evidence(out_dir, timeline, cw_datapoints, activities, summary)
        print(
            f"[{iso_utc()}] Cleanup done (service={svc_status}, "
            f"remaining_targets={cleanup_report['verified_remaining_targets']}). "
            f"Evidence exported to {out_dir}",
            flush=True,
        )

    return 0 if outcome == "success_scale_out_and_in" else 1


if __name__ == "__main__":
    sys.exit(main())
