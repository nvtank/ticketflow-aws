#!/usr/bin/env python3
"""
Read-only AWS CloudWatch & ECS evidence collector for TicketFlow load-2000.

Collects sanitized baseline snapshots and exact UTC window time-series (60s)
for ECS, ALB, Application Auto Scaling, RDS, and ElastiCache (Valkey).

No cloud resources are created or modified. No secrets, PII, full account IDs,
private IPs, or connection endpoints are written to evidence outputs.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

DEFAULT_PROFILE = "tixflow"
DEFAULT_REGION = "ap-southeast-1"
DEFAULT_CLUSTER = "tixflow72"
DEFAULT_ALB_NAME = "tixflow72"
DEFAULT_RDS_ID = "tixflow72"
DEFAULT_VALKEY_RG = "tixflow72"
DEFAULT_OUT_DIR = Path(__file__).resolve().parent


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0)


def to_utc_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, dt.datetime):
        return value.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if isinstance(value, str):
        s = value.strip()
        if not s:
            return None
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        try:
            parsed = dt.datetime.fromisoformat(s)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=dt.timezone.utc)
            return parsed.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            return value
    return str(value)


def parse_utc(value: str) -> dt.datetime:
    s = value.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    parsed = dt.datetime.fromisoformat(s)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def mask_ip(ip: str) -> str:
    digest = hashlib.sha256(ip.encode("utf-8")).hexdigest()[:8]
    return f"ip-masked-{digest}"


def sanitize_text(text: str, account_id: str | None = None) -> str:
    if account_id and len(account_id) == 12:
        text = text.replace(account_id, f"********{account_id[-4:]}")
    # Redact any remaining 12-digit AWS account IDs in ARNs
    text = re.sub(r"(arn:aws[a-z-]*:[a-z0-9-]+:[a-z0-9-]*:)\d{8}(\d{4}):", r"\1********\2:", text)
    # Redact RFC1918 private IPv4 addresses
    text = re.sub(
        r"\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b",
        lambda m: mask_ip(m.group(0)),
        text,
    )
    # Redact AWS access keys if ever present
    text = re.sub(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b", "REDACTED_ACCESS_KEY", text)
    # Redact emails if ever present
    text = re.sub(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "REDACTED_EMAIL", text)
    return text


def sanitize_obj(obj: Any, account_id: str | None = None) -> Any:
    raw = json.dumps(obj, default=str)
    cleaned = sanitize_text(raw, account_id=account_id)
    return json.loads(cleaned)


def assert_sanitized(text: str, account_id: str | None = None) -> None:
    if account_id and account_id in text:
        raise RuntimeError("Sanitization check failed: raw AWS account ID detected in output")
    for pat, label in [
        (r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b", "AWS access key"),
        (r"\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b", "private IPv4"),
        (r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "email address"),
    ]:
        if re.search(pat, text):
            raise RuntimeError(f"Sanitization check failed: {label} detected in output")


class AwsClient:
    def __init__(self, profile: str, region: str):
        self.profile = profile
        self.region = region

    def call(self, *args: str, allow_error: bool = False) -> dict[str, Any]:
        cmd = [
            "aws",
            "--profile",
            self.profile,
            "--region",
            self.region,
            "--output",
            "json",
            *args,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            if allow_error:
                return {"_error": res.stderr.strip()}
            raise RuntimeError(f"AWS CLI failed ({' '.join(args)}): {res.stderr.strip()}")
        return json.loads(res.stdout) if res.stdout.strip() else {}


def verify_account(aws: AwsClient, expected_suffix: str = "4773") -> tuple[str, str]:
    ident = aws.call("sts", "get-caller-identity")
    acct = ident.get("Account", "")
    if expected_suffix and not acct.endswith(expected_suffix):
        raise RuntimeError(f"Account suffix mismatch: expected *{expected_suffix}, got *{acct[-4:]}")
    return acct, f"********{acct[-4:]}"


def arn_suffix(arn: str | None) -> str:
    if not arn:
        return ""
    return arn.split("/")[-1]


def alb_dimension_from_arn(arn: str) -> str:
    # arn:aws:elasticloadbalancing:region:acct:loadbalancer/app/name/id -> app/name/id
    marker = ":loadbalancer/"
    return arn.split(marker, 1)[1] if marker in arn else arn


def tg_dimension_from_arn(arn: str) -> str:
    # arn:aws:elasticloadbalancing:region:acct:targetgroup/name/id -> targetgroup/name/id
    marker = ":targetgroup/"
    return "targetgroup/" + arn.split(marker, 1)[1] if marker in arn else arn


def summarize_values(values: list[float]) -> dict[str, float | int | None]:
    if not values:
        return {
            "count": 0,
            "zeroCount": 0,
            "nonZeroCount": 0,
            "min": None,
            "avg": None,
            "max": None,
            "sum": None,
            "latest": None,
        }
    zero_count = sum(1 for v in values if v == 0)
    return {
        "count": len(values),
        "zeroCount": zero_count,
        "nonZeroCount": len(values) - zero_count,
        "min": round(min(values), 6),
        "avg": round(sum(values) / len(values), 6),
        "max": round(max(values), 6),
        "sum": round(sum(values), 6),
        "latest": round(values[-1], 6),
    }


def compute_coverage(
    timestamps: list[str | None],
    start_utc: dt.datetime,
    end_utc: dt.datetime,
    period: int,
) -> dict[str, Any]:
    expected_buckets: list[str] = []
    cur = start_utc
    while cur < end_utc:
        expected_buckets.append(to_utc_iso(cur) or "")
        cur += dt.timedelta(seconds=period)
    present = {t for t in timestamps if t}
    missing = [b for b in expected_buckets if b not in present]
    expected_n = len(expected_buckets)
    actual_n = len(present)
    if actual_n == 0:
        status = "no_datapoints"
    elif len(missing) == 0:
        status = "complete"
    else:
        status = "partial"
    return {
        "expectedBuckets": expected_n,
        "actualPoints": actual_n,
        "missingBucketsCount": len(missing),
        "missingBucketsUtc": missing,
        "coveragePct": round((actual_n / expected_n) * 100.0, 2) if expected_n else 0.0,
        "firstTsUtc": timestamps[0] if timestamps else None,
        "lastTsUtc": timestamps[-1] if timestamps else None,
        "status": status,
    }


def query_metric_data(
    aws: AwsClient,
    queries: list[dict[str, Any]],
    start_utc: dt.datetime,
    end_utc: dt.datetime,
    period: int = 60,
) -> dict[str, dict[str, Any]]:
    results: dict[str, dict[str, Any]] = {}
    # CloudWatch get-metric-data accepts up to 500 queries per call; batch by 50 for cleanliness
    batch_size = 50
    for i in range(0, len(queries), batch_size):
        batch = queries[i : i + batch_size]
        payload = json.dumps(batch)
        resp = aws.call(
            "cloudwatch",
            "get-metric-data",
            "--metric-data-queries",
            payload,
            "--start-time",
            to_utc_iso(start_utc) or "",
            "--end-time",
            to_utc_iso(end_utc) or "",
            "--scan-by",
            "TimestampAscending",
        )
        for item in resp.get("MetricDataResults", []):
            qid = item["Id"]
            timestamps = [to_utc_iso(ts) for ts in item.get("Timestamps", [])]
            values = [round(float(v), 6) for v in item.get("Values", [])]
            points = [{"ts": t, "val": v} for t, v in zip(timestamps, values)]
            results[qid] = {
                "label": item.get("Label", qid),
                "status": item.get("StatusCode"),
                "coverage": compute_coverage(timestamps, start_utc, end_utc, period),
                "summary": summarize_values(values),
                "points": points,
            }
    return results


def mq(
    qid: str,
    namespace: str,
    metric: str,
    dimensions: list[dict[str, str]],
    stat: str,
    period: int = 60,
    label: str | None = None,
) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "Id": qid,
        "MetricStat": {
            "Metric": {
                "Namespace": namespace,
                "MetricName": metric,
                "Dimensions": dimensions,
            },
            "Period": period,
            "Stat": stat,
        },
        "ReturnData": True,
    }
    if label:
        entry["Label"] = label
    return entry


def collect_ecs_state(aws: AwsClient, cluster: str) -> dict[str, Any]:
    svc_arns = aws.call("ecs", "list-services", "--cluster", cluster).get("serviceArns", [])
    svc_names = sorted(arn_suffix(a) for a in svc_arns)
    services_out: list[dict[str, Any]] = []
    if svc_names:
        desc = aws.call("ecs", "describe-services", "--cluster", cluster, "--services", *svc_names)
        for s in sorted(desc.get("services", []), key=lambda x: x["serviceName"]):
            deployments = [
                {
                    "id": d.get("id"),
                    "status": d.get("status"),
                    "taskDefinition": arn_suffix(d.get("taskDefinition")),
                    "desiredCount": d.get("desiredCount"),
                    "runningCount": d.get("runningCount"),
                    "pendingCount": d.get("pendingCount"),
                    "rolloutState": d.get("rolloutState"),
                    "createdAtUtc": to_utc_iso(d.get("createdAt")),
                    "updatedAtUtc": to_utc_iso(d.get("updatedAt")),
                }
                for d in s.get("deployments", [])
            ]
            events = [
                {
                    "id": e.get("id"),
                    "createdAtUtc": to_utc_iso(e.get("createdAt")),
                    "message": e.get("message"),
                }
                for e in s.get("events", [])[:25]
            ]
            services_out.append(
                {
                    "serviceName": s["serviceName"],
                    "status": s.get("status"),
                    "launchType": s.get("launchType"),
                    "taskDefinition": arn_suffix(s.get("taskDefinition")),
                    "desiredCount": s.get("desiredCount"),
                    "runningCount": s.get("runningCount"),
                    "pendingCount": s.get("pendingCount"),
                    "healthCheckGracePeriodSeconds": s.get("healthCheckGracePeriodSeconds"),
                    "deployments": deployments,
                    "recentEvents": events,
                }
            )

    def fetch_tasks(desired_status: str) -> list[dict[str, Any]]:
        tarns = aws.call(
            "ecs", "list-tasks", "--cluster", cluster, "--desired-status", desired_status
        ).get("taskArns", [])
        tasks_out: list[dict[str, Any]] = []
        for i in range(0, len(tarns), 100):
            batch = tarns[i : i + 100]
            tdesc = aws.call("ecs", "describe-tasks", "--cluster", cluster, "--tasks", *batch)
            for t in tdesc.get("tasks", []):
                containers = []
                for c in t.get("containers", []):
                    # ECS does not expose a native kube-style restartCount unless managed;
                    # capture exitCode, reason, lastStatus, healthStatus, and restart count if present.
                    containers.append(
                        {
                            "name": c.get("name"),
                            "lastStatus": c.get("lastStatus"),
                            "healthStatus": c.get("healthStatus"),
                            "exitCode": c.get("exitCode"),
                            "reason": c.get("reason"),
                            "restartCount": c.get("restartCount", 0),
                        }
                    )
                tasks_out.append(
                    {
                        "taskId": arn_suffix(t.get("taskArn")),
                        "group": t.get("group"),
                        "taskDefinition": arn_suffix(t.get("taskDefinitionArn")),
                        "availabilityZone": t.get("availabilityZone"),
                        "launchType": t.get("launchType"),
                        "cpu": t.get("cpu"),
                        "memory": t.get("memory"),
                        "desiredStatus": t.get("desiredStatus"),
                        "lastStatus": t.get("lastStatus"),
                        "healthStatus": t.get("healthStatus"),
                        "connectivity": t.get("connectivity"),
                        "createdAtUtc": to_utc_iso(t.get("createdAt")),
                        "startedAtUtc": to_utc_iso(t.get("startedAt")),
                        "stoppedAtUtc": to_utc_iso(t.get("stoppedAt")),
                        "stopCode": t.get("stopCode"),
                        "stoppedReason": t.get("stoppedReason"),
                        "containers": containers,
                    }
                )
        tasks_out.sort(key=lambda x: (x.get("group") or "", x.get("taskId") or ""))
        return tasks_out

    running_tasks = fetch_tasks("RUNNING")
    stopped_tasks = fetch_tasks("STOPPED")

    # Service-level restart summary (stopped tasks belonging to service:* groups)
    service_stopped = [t for t in stopped_tasks if (t.get("group") or "").startswith("service:")]
    return {
        "clusterName": cluster,
        "services": services_out,
        "runningTasks": running_tasks,
        "stoppedTasks": stopped_tasks,
        "summary": {
            "serviceCount": len(services_out),
            "runningTaskCount": len(running_tasks),
            "stoppedTaskCountTotal": len(stopped_tasks),
            "stoppedServiceTaskCount": len(service_stopped),
            "containerRestartCountSum": sum(
                c.get("restartCount", 0) for t in running_tasks for c in t.get("containers", [])
            ),
        },
    }


def collect_alb_state(aws: AwsClient, alb_name: str) -> dict[str, Any]:
    lbs = aws.call("elbv2", "describe-load-balancers", "--names", alb_name).get("LoadBalancers", [])
    if not lbs:
        raise RuntimeError(f"ALB '{alb_name}' not found")
    lb = lbs[0]
    lb_arn = lb["LoadBalancerArn"]
    lb_dim = alb_dimension_from_arn(lb_arn)

    tgs = aws.call("elbv2", "describe-target-groups", "--load-balancer-arn", lb_arn).get("TargetGroups", [])
    tgs_out: list[dict[str, Any]] = []
    for tg in sorted(tgs, key=lambda x: x["TargetGroupName"]):
        tg_arn = tg["TargetGroupArn"]
        tg_dim = tg_dimension_from_arn(tg_arn)
        th = aws.call("elbv2", "describe-target-health", "--target-group-arn", tg_arn).get(
            "TargetHealthDescriptions", []
        )
        targets = []
        counts: dict[str, int] = {}
        for d in th:
            state = d.get("TargetHealth", {}).get("State", "unknown")
            counts[state] = counts.get(state, 0) + 1
            raw_id = d.get("Target", {}).get("Id", "")
            targets.append(
                {
                    "targetIdMasked": mask_ip(raw_id) if re.match(r"^\d+\.\d+\.\d+\.\d+$", raw_id) else raw_id,
                    "port": d.get("Target", {}).get("Port"),
                    "availabilityZone": d.get("Target", {}).get("AvailabilityZone"),
                    "state": state,
                    "reason": d.get("TargetHealth", {}).get("Reason"),
                    "description": d.get("TargetHealth", {}).get("Description"),
                }
            )
        tgs_out.append(
            {
                "name": tg["TargetGroupName"],
                "dimension": tg_dim,
                "protocol": tg.get("Protocol"),
                "port": tg.get("Port"),
                "targetType": tg.get("TargetType"),
                "healthCheckPath": tg.get("HealthCheckPath"),
                "healthCheckIntervalSeconds": tg.get("HealthCheckIntervalSeconds"),
                "healthCheckTimeoutSeconds": tg.get("HealthCheckTimeoutSeconds"),
                "healthyThresholdCount": tg.get("HealthyThresholdCount"),
                "unhealthyThresholdCount": tg.get("UnhealthyThresholdCount"),
                "targetCountsByState": counts,
                "totalTargets": len(targets),
                "targets": targets,
            }
        )

    return {
        "loadBalancerName": lb["LoadBalancerName"],
        "dimension": lb_dim,
        "type": lb.get("Type"),
        "scheme": lb.get("Scheme"),
        "state": lb.get("State", {}).get("Code"),
        "availabilityZones": sorted(az.get("ZoneName", "") for az in lb.get("AvailabilityZones", [])),
        "targetGroups": tgs_out,
    }


def collect_autoscaling_state(aws: AwsClient, cluster: str) -> dict[str, Any]:
    targets = aws.call(
        "application-autoscaling", "describe-scalable-targets", "--service-namespace", "ecs"
    ).get("ScalableTargets", [])
    policies = aws.call(
        "application-autoscaling", "describe-scaling-policies", "--service-namespace", "ecs"
    ).get("ScalingPolicies", [])
    activities = aws.call(
        "application-autoscaling",
        "describe-scaling-activities",
        "--service-namespace",
        "ecs",
        "--max-results",
        "50",
    ).get("ScalingActivities", [])

    prefix = f"service/{cluster}/"
    targets_out = [
        {
            "resourceId": t.get("ResourceId"),
            "scalableDimension": t.get("ScalableDimension"),
            "minCapacity": t.get("MinCapacity"),
            "maxCapacity": t.get("MaxCapacity"),
            "suspendedState": t.get("SuspendedState"),
            "creationTimeUtc": to_utc_iso(t.get("CreationTime")),
        }
        for t in targets
        if (t.get("ResourceId") or "").startswith(prefix)
    ]
    policies_out = []
    for p in policies:
        if not (p.get("ResourceId") or "").startswith(prefix):
            continue
        cfg = p.get("TargetTrackingScalingPolicyConfiguration", {})
        policies_out.append(
            {
                "policyName": p.get("PolicyName"),
                "resourceId": p.get("ResourceId"),
                "policyType": p.get("PolicyType"),
                "predefinedMetricType": cfg.get("PredefinedMetricSpecification", {}).get("PredefinedMetricType"),
                "targetValue": cfg.get("TargetValue"),
                "scaleInCooldown": cfg.get("ScaleInCooldown"),
                "scaleOutCooldown": cfg.get("ScaleOutCooldown"),
                "disableScaleIn": cfg.get("DisableScaleIn", False),
            }
        )
    activities_out = [
        {
            "activityId": a.get("ActivityId"),
            "resourceId": a.get("ResourceId"),
            "statusCode": a.get("StatusCode"),
            "statusMessage": a.get("StatusMessage"),
            "description": a.get("Description"),
            "cause": a.get("Cause"),
            "startTimeUtc": to_utc_iso(a.get("StartTime")),
            "endTimeUtc": to_utc_iso(a.get("EndTime")),
        }
        for a in activities
        if (a.get("ResourceId") or "").startswith(prefix)
    ]

    alarms = aws.call("cloudwatch", "describe-alarms").get("MetricAlarms", [])
    alarms_out = [
        {
            "alarmName": al.get("AlarmName"),
            "stateValue": al.get("StateValue"),
            "stateReason": al.get("StateReason"),
            "stateUpdatedTimestampUtc": to_utc_iso(al.get("StateUpdatedTimestamp")),
            "namespace": al.get("Namespace"),
            "metricName": al.get("MetricName"),
            "threshold": al.get("Threshold"),
            "comparisonOperator": al.get("ComparisonOperator"),
            "period": al.get("Period"),
            "evaluationPeriods": al.get("EvaluationPeriods"),
        }
        for al in alarms
        if cluster in (al.get("AlarmName") or "")
    ]

    return {
        "scalableTargets": sorted(targets_out, key=lambda x: x["resourceId"]),
        "scalingPolicies": sorted(policies_out, key=lambda x: x["resourceId"]),
        "recentScalingActivities": activities_out,
        "cloudWatchAlarms": sorted(alarms_out, key=lambda x: x["alarmName"]),
    }


def collect_rds_state(aws: AwsClient, db_id: str) -> dict[str, Any]:
    dbs = aws.call("rds", "describe-db-instances", "--db-instance-identifier", db_id).get("DBInstances", [])
    if not dbs:
        raise RuntimeError(f"RDS instance '{db_id}' not found")
    db = dbs[0]
    return {
        "dbInstanceIdentifier": db.get("DBInstanceIdentifier"),
        "engine": db.get("Engine"),
        "engineVersion": db.get("EngineVersion"),
        "dbInstanceClass": db.get("DBInstanceClass"),
        "status": db.get("DBInstanceStatus"),
        "availabilityZone": db.get("AvailabilityZone"),
        "multiAZ": db.get("MultiAZ"),
        "storageType": db.get("StorageType"),
        "allocatedStorageGiB": db.get("AllocatedStorage"),
        "maxAllocatedStorageGiB": db.get("MaxAllocatedStorage"),
        "storageEncrypted": db.get("StorageEncrypted"),
        "publiclyAccessible": db.get("PubliclyAccessible"),
        "performanceInsightsEnabled": db.get("PerformanceInsightsEnabled"),
        "instanceCreateTimeUtc": to_utc_iso(db.get("InstanceCreateTime")),
    }


def collect_valkey_state(aws: AwsClient, rg_id: str) -> dict[str, Any]:
    rgs = aws.call("elasticache", "describe-replication-groups", "--replication-group-id", rg_id).get(
        "ReplicationGroups", []
    )
    if not rgs:
        raise RuntimeError(f"ElastiCache replication group '{rg_id}' not found")
    rg = rgs[0]
    member_ids = sorted(rg.get("MemberClusters", []))
    nodes_out: list[dict[str, Any]] = []
    for cid in member_ids:
        ccs = aws.call(
            "elasticache", "describe-cache-clusters", "--cache-cluster-id", cid, "--show-cache-node-info"
        ).get("CacheClusters", [])
        if not ccs:
            continue
        cc = ccs[0]
        nodes_out.append(
            {
                "cacheClusterId": cc.get("CacheClusterId"),
                "engine": cc.get("Engine"),
                "engineVersion": cc.get("EngineVersion"),
                "cacheNodeType": cc.get("CacheNodeType"),
                "status": cc.get("CacheClusterStatus"),
                "preferredAvailabilityZone": cc.get("PreferredAvailabilityZone"),
                "numCacheNodes": cc.get("NumCacheNodes"),
                "cacheClusterCreateTimeUtc": to_utc_iso(cc.get("CacheClusterCreateTime")),
            }
        )

    roles: dict[str, str] = {}
    for ng in rg.get("NodeGroups", []):
        for m in ng.get("NodeGroupMembers", []):
            cid = m.get("CacheClusterId")
            if cid:
                roles[cid] = m.get("CurrentRole", "unknown")
    for n in nodes_out:
        n["role"] = roles.get(n["cacheClusterId"], "unknown")

    return {
        "replicationGroupId": rg.get("ReplicationGroupId"),
        "status": rg.get("Status"),
        "automaticFailover": rg.get("AutomaticFailover"),
        "multiAZ": rg.get("MultiAZ"),
        "cacheNodeType": rg.get("CacheNodeType"),
        "memberClusters": member_ids,
        "nodes": nodes_out,
    }


def build_metric_queries(
    cluster: str,
    service_names: list[str],
    alb_dim: str,
    tg_dims: dict[str, str],
    rds_id: str,
    valkey_cluster_ids: list[str],
    period: int = 60,
) -> list[dict[str, Any]]:
    queries: list[dict[str, Any]] = []

    # ECS Service CPU & Memory (60s)
    for svc in service_names:
        safe = re.sub(r"[^a-z0-9_]", "_", svc.lower())
        dims = [{"Name": "ClusterName", "Value": cluster}, {"Name": "ServiceName", "Value": svc}]
        queries.append(mq(f"ecs_{safe}_cpu_avg", "AWS/ECS", "CPUUtilization", dims, "Average", period, f"ECS {svc} CPU Avg (%)"))
        queries.append(mq(f"ecs_{safe}_cpu_max", "AWS/ECS", "CPUUtilization", dims, "Maximum", period, f"ECS {svc} CPU Max (%)"))
        queries.append(mq(f"ecs_{safe}_mem_avg", "AWS/ECS", "MemoryUtilization", dims, "Average", period, f"ECS {svc} Mem Avg (%)"))
        queries.append(mq(f"ecs_{safe}_mem_max", "AWS/ECS", "MemoryUtilization", dims, "Maximum", period, f"ECS {svc} Mem Max (%)"))

    # ALB LoadBalancer metrics (60s)
    lb_dims = [{"Name": "LoadBalancer", "Value": alb_dim}]
    queries.extend(
        [
            mq("alb_requests", "AWS/ApplicationELB", "RequestCount", lb_dims, "Sum", period, "ALB RequestCount Sum"),
            mq("alb_elb_5xx", "AWS/ApplicationELB", "HTTPCode_ELB_5XX_Count", lb_dims, "Sum", period, "ALB ELB 5XX Sum"),
            mq("alb_elb_4xx", "AWS/ApplicationELB", "HTTPCode_ELB_4XX_Count", lb_dims, "Sum", period, "ALB ELB 4XX Sum"),
            mq("alb_target_5xx", "AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", lb_dims, "Sum", period, "ALB Target 5XX Sum"),
            mq("alb_target_4xx", "AWS/ApplicationELB", "HTTPCode_Target_4XX_Count", lb_dims, "Sum", period, "ALB Target 4XX Sum"),
            mq("alb_target_2xx", "AWS/ApplicationELB", "HTTPCode_Target_2XX_Count", lb_dims, "Sum", period, "ALB Target 2XX Sum"),
            mq("alb_rt_avg", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "Average", period, "ALB TargetResponseTime Avg (s)"),
            mq("alb_rt_p50", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "p50", period, "ALB TargetResponseTime p50 (s)"),
            mq("alb_rt_p90", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "p90", period, "ALB TargetResponseTime p90 (s)"),
            mq("alb_rt_p95", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "p95", period, "ALB TargetResponseTime p95 (s)"),
            mq("alb_rt_p99", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "p99", period, "ALB TargetResponseTime p99 (s)"),
            mq("alb_rt_max", "AWS/ApplicationELB", "TargetResponseTime", lb_dims, "Maximum", period, "ALB TargetResponseTime Max (s)"),
            mq("alb_active_conn_avg", "AWS/ApplicationELB", "ActiveConnectionCount", lb_dims, "Average", period, "ALB ActiveConnectionCount Avg"),
            mq("alb_active_conn_max", "AWS/ApplicationELB", "ActiveConnectionCount", lb_dims, "Maximum", period, "ALB ActiveConnectionCount Max"),
            mq("alb_target_conn_err", "AWS/ApplicationELB", "TargetConnectionErrorCount", lb_dims, "Sum", period, "ALB TargetConnectionErrorCount Sum"),
            mq("alb_rejected_conn", "AWS/ApplicationELB", "RejectedConnectionCount", lb_dims, "Sum", period, "ALB RejectedConnectionCount Sum"),
        ]
    )

    # ALB TargetGroup metrics (60s)
    for tg_name, tg_dim in sorted(tg_dims.items()):
        safe = re.sub(r"[^a-z0-9_]", "_", tg_name.lower())
        dims = [{"Name": "TargetGroup", "Value": tg_dim}, {"Name": "LoadBalancer", "Value": alb_dim}]
        queries.extend(
            [
                mq(f"tg_{safe}_healthy_min", "AWS/ApplicationELB", "HealthyHostCount", dims, "Minimum", period, f"TG {tg_name} HealthyHostCount Min"),
                mq(f"tg_{safe}_healthy_avg", "AWS/ApplicationELB", "HealthyHostCount", dims, "Average", period, f"TG {tg_name} HealthyHostCount Avg"),
                mq(f"tg_{safe}_healthy_max", "AWS/ApplicationELB", "HealthyHostCount", dims, "Maximum", period, f"TG {tg_name} HealthyHostCount Max"),
                mq(f"tg_{safe}_unhealthy_max", "AWS/ApplicationELB", "UnHealthyHostCount", dims, "Maximum", period, f"TG {tg_name} UnHealthyHostCount Max"),
                mq(f"tg_{safe}_requests", "AWS/ApplicationELB", "RequestCount", dims, "Sum", period, f"TG {tg_name} RequestCount Sum"),
                mq(f"tg_{safe}_5xx", "AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", dims, "Sum", period, f"TG {tg_name} Target 5XX Sum"),
                mq(f"tg_{safe}_4xx", "AWS/ApplicationELB", "HTTPCode_Target_4XX_Count", dims, "Sum", period, f"TG {tg_name} Target 4XX Sum"),
                mq(f"tg_{safe}_2xx", "AWS/ApplicationELB", "HTTPCode_Target_2XX_Count", dims, "Sum", period, f"TG {tg_name} Target 2XX Sum"),
                mq(f"tg_{safe}_rt_avg", "AWS/ApplicationELB", "TargetResponseTime", dims, "Average", period, f"TG {tg_name} RT Avg (s)"),
                mq(f"tg_{safe}_rt_p95", "AWS/ApplicationELB", "TargetResponseTime", dims, "p95", period, f"TG {tg_name} RT p95 (s)"),
                mq(f"tg_{safe}_rt_p99", "AWS/ApplicationELB", "TargetResponseTime", dims, "p99", period, f"TG {tg_name} RT p99 (s)"),
            ]
        )

    # RDS metrics (60s)
    rds_dims = [{"Name": "DBInstanceIdentifier", "Value": rds_id}]
    queries.extend(
        [
            mq("rds_conn_avg", "AWS/RDS", "DatabaseConnections", rds_dims, "Average", period, "RDS DatabaseConnections Avg"),
            mq("rds_conn_max", "AWS/RDS", "DatabaseConnections", rds_dims, "Maximum", period, "RDS DatabaseConnections Max"),
            mq("rds_cpu_avg", "AWS/RDS", "CPUUtilization", rds_dims, "Average", period, "RDS CPUUtilization Avg (%)"),
            mq("rds_cpu_max", "AWS/RDS", "CPUUtilization", rds_dims, "Maximum", period, "RDS CPUUtilization Max (%)"),
            mq("rds_free_mem_min", "AWS/RDS", "FreeableMemory", rds_dims, "Minimum", period, "RDS FreeableMemory Min (B)"),
            mq("rds_free_storage_min", "AWS/RDS", "FreeStorageSpace", rds_dims, "Minimum", period, "RDS FreeStorageSpace Min (B)"),
            mq("rds_read_iops_avg", "AWS/RDS", "ReadIOPS", rds_dims, "Average", period, "RDS ReadIOPS Avg"),
            mq("rds_write_iops_avg", "AWS/RDS", "WriteIOPS", rds_dims, "Average", period, "RDS WriteIOPS Avg"),
            mq("rds_read_lat_avg", "AWS/RDS", "ReadLatency", rds_dims, "Average", period, "RDS ReadLatency Avg (s)"),
            mq("rds_write_lat_avg", "AWS/RDS", "WriteLatency", rds_dims, "Average", period, "RDS WriteLatency Avg (s)"),
            mq("rds_swap_max", "AWS/RDS", "SwapUsage", rds_dims, "Maximum", period, "RDS SwapUsage Max (B)"),
            mq("rds_cpu_credit_min", "AWS/RDS", "CPUCreditBalance", rds_dims, "Minimum", period, "RDS CPUCreditBalance Min"),
        ]
    )

    # Valkey / ElastiCache metrics per cluster node (60s)
    for cid in valkey_cluster_ids:
        safe = re.sub(r"[^a-z0-9_]", "_", cid.lower())
        dims = [{"Name": "CacheClusterId", "Value": cid}]
        queries.extend(
            [
                mq(f"vk_{safe}_cpu_avg", "AWS/ElastiCache", "CPUUtilization", dims, "Average", period, f"Valkey {cid} CPU Avg (%)"),
                mq(f"vk_{safe}_cpu_max", "AWS/ElastiCache", "CPUUtilization", dims, "Maximum", period, f"Valkey {cid} CPU Max (%)"),
                mq(f"vk_{safe}_ecpu_avg", "AWS/ElastiCache", "EngineCPUUtilization", dims, "Average", period, f"Valkey {cid} EngineCPU Avg (%)"),
                mq(f"vk_{safe}_ecpu_max", "AWS/ElastiCache", "EngineCPUUtilization", dims, "Maximum", period, f"Valkey {cid} EngineCPU Max (%)"),
                mq(f"vk_{safe}_mem_pct_max", "AWS/ElastiCache", "DatabaseMemoryUsagePercentage", dims, "Maximum", period, f"Valkey {cid} MemUsage Max (%)"),
                mq(f"vk_{safe}_free_mem_min", "AWS/ElastiCache", "FreeableMemory", dims, "Minimum", period, f"Valkey {cid} FreeableMemory Min (B)"),
                mq(f"vk_{safe}_conn_avg", "AWS/ElastiCache", "CurrConnections", dims, "Average", period, f"Valkey {cid} CurrConnections Avg"),
                mq(f"vk_{safe}_conn_max", "AWS/ElastiCache", "CurrConnections", dims, "Maximum", period, f"Valkey {cid} CurrConnections Max"),
                mq(f"vk_{safe}_hits", "AWS/ElastiCache", "CacheHits", dims, "Sum", period, f"Valkey {cid} CacheHits Sum"),
                mq(f"vk_{safe}_misses", "AWS/ElastiCache", "CacheMisses", dims, "Sum", period, f"Valkey {cid} CacheMisses Sum"),
                mq(f"vk_{safe}_evictions", "AWS/ElastiCache", "Evictions", dims, "Sum", period, f"Valkey {cid} Evictions Sum"),
                mq(f"vk_{safe}_items_max", "AWS/ElastiCache", "CurrItems", dims, "Maximum", period, f"Valkey {cid} CurrItems Max"),
                mq(f"vk_{safe}_repl_lag_max", "AWS/ElastiCache", "ReplicationLag", dims, "Maximum", period, f"Valkey {cid} ReplicationLag Max (s)"),
            ]
        )

    return queries


def fmt_num(val: float | int | None, suffix: str = "") -> str:
    if val is None:
        return "n/a"
    if isinstance(val, float):
        if abs(val) >= 1000:
            return f"{val:,.2f}{suffix}"
        return f"{val:.4f}{suffix}".rstrip("0").rstrip(".") + (suffix if "." in f"{val:.4f}" else "")
    return f"{val}{suffix}"


def fmt_val(val: float | int | None) -> str:
    if val is None:
        return "n/a"
    if isinstance(val, float):
        return f"{val:.4f}".rstrip("0").rstrip(".")
    return str(val)


def render_baseline_md(data: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append("# AWS CloudWatch & ECS Baseline Evidence")
    lines.append("")
    lines.append(f"- **Captured At (UTC):** `{data['capturedAtUtc']}`")
    lines.append(f"- **Profile / Region / Account:** `{data['profile']}` / `{data['region']}` / `{data['accountMasked']}`")
    lines.append(f"- **Baseline Metric Lookback (60s):** `{data['metricWindowUtc']['start']}` -> `{data['metricWindowUtc']['end']}`")
    lines.append("")

    ecs = data["ecs"]
    lines.append("## 1. ECS Services & Running Tasks")
    lines.append("")
    lines.append("| Service | Status | Launch | Task Definition | Desired | Running | Pending |")
    lines.append("| --- | --- | --- | --- | ---: | ---: | ---: |")
    for s in ecs["services"]:
        lines.append(
            f"| `{s['serviceName']}` | {s['status']} | {s['launchType']} | `{s['taskDefinition']}` | "
            f"{s['desiredCount']} | {s['runningCount']} | {s['pendingCount']} |"
        )
    lines.append("")
    lines.append("### Running Task IDs & Restart Counts")
    lines.append("")
    lines.append("| Group | Task ID | Task Def | AZ | CPU/Mem | Status | Started (UTC) | Container Restarts |")
    lines.append("| --- | --- | --- | --- | --- | --- | --- | ---: |")
    for t in ecs["runningTasks"]:
        restarts = sum(c.get("restartCount", 0) for c in t.get("containers", []))
        lines.append(
            f"| `{t['group']}` | `{t['taskId']}` | `{t['taskDefinition']}` | `{t['availabilityZone']}` | "
            f"{t['cpu']}/{t['memory']} | {t['lastStatus']} | `{t['startedAtUtc']}` | {restarts} |"
        )
    lines.append("")
    lines.append(
        f"- **Stopped Tasks Visible in ECS:** {ecs['summary']['stoppedTaskCountTotal']} total "
        f"({ecs['summary']['stoppedServiceTaskCount']} service tasks)"
    )
    if ecs["stoppedTasks"]:
        for t in ecs["stoppedTasks"]:
            codes = [f"{c['name']}:exit={c.get('exitCode')}" for c in t.get("containers", [])]
            lines.append(
                f"  - `{t['taskId']}` (`{t['group']}`): stopped `{t['stoppedAtUtc']}`, "
                f"stopCode=`{t['stopCode']}`, containers=[{', '.join(codes)}]"
            )
    lines.append("")

    alb = data["alb"]
    lines.append("## 2. ALB & Target Group Health")
    lines.append("")
    lines.append(
        f"- **ALB:** `{alb['loadBalancerName']}` (`{alb['type']}`, `{alb['scheme']}`, state=`{alb['state']}`, "
        f"AZs={', '.join(alb['availabilityZones'])})"
    )
    lines.append("")
    lines.append("| Target Group | Port | Health Path | Total | States |")
    lines.append("| --- | ---: | --- | ---: | --- |")
    for tg in alb["targetGroups"]:
        states_str = ", ".join(f"{k}={v}" for k, v in sorted(tg["targetCountsByState"].items()))
        lines.append(
            f"| `{tg['name']}` | {tg['port']} | `{tg['healthCheckPath']}` | {tg['totalTargets']} | {states_str} |"
        )
    lines.append("")

    aas = data["autoscaling"]
    lines.append("## 3. ECS Application Auto Scaling & Alarms")
    lines.append("")
    lines.append("| Resource | Min | Max | Scaling Policy | Metric | Target | In/Out Cooldown (s) |")
    lines.append("| --- | ---: | ---: | --- | --- | ---: | --- |")
    pol_by_res = {p["resourceId"]: p for p in aas["scalingPolicies"]}
    for t in aas["scalableTargets"]:
        p = pol_by_res.get(t["resourceId"], {})
        lines.append(
            f"| `{t['resourceId']}` | {t['minCapacity']} | {t['maxCapacity']} | `{p.get('policyName', 'n/a')}` | "
            f"`{p.get('predefinedMetricType', 'n/a')}` | {p.get('targetValue', 'n/a')} | "
            f"{p.get('scaleInCooldown', 'n/a')}/{p.get('scaleOutCooldown', 'n/a')} |"
        )
    lines.append("")
    lines.append(f"- **Recent Scaling Activities:** {len(aas['recentScalingActivities'])}")
    lines.append("- **CloudWatch Alarms:**")
    for al in aas["cloudWatchAlarms"]:
        lines.append(
            f"  - `{al['alarmName']}`: state=`{al['stateValue']}` (updated `{al['stateUpdatedTimestampUtc']}`, threshold={al['threshold']})"
        )
    lines.append("")

    rds = data["rds"]
    lines.append("## 4. RDS Baseline")
    lines.append("")
    lines.append(
        f"- **Instance:** `{rds['dbInstanceIdentifier']}` | `{rds['engine']} {rds['engineVersion']}` | "
        f"`{rds['dbInstanceClass']}` | status=`{rds['status']}` | AZ=`{rds['availabilityZone']}` | "
        f"MultiAZ=`{rds['multiAZ']}` | storage=`{rds['allocatedStorageGiB']}GiB` ({rds['storageType']}, max={rds['maxAllocatedStorageGiB']}GiB)"
    )
    lines.append("")

    vk = data["valkey"]
    lines.append("## 5. ElastiCache Valkey Baseline")
    lines.append("")
    lines.append(
        f"- **Replication Group:** `{vk['replicationGroupId']}` | status=`{vk['status']}` | "
        f"nodeType=`{vk['cacheNodeType']}` | multiAZ=`{vk['multiAZ']}` | autoFailover=`{vk['automaticFailover']}`"
    )
    lines.append("")
    lines.append("| Cluster ID | Role | Engine | Node Type | AZ | Status |")
    lines.append("| --- | --- | --- | --- | --- | --- |")
    for n in vk["nodes"]:
        lines.append(
            f"| `{n['cacheClusterId']}` | {n['role']} | `{n['engine']} {n['engineVersion']}` | "
            f"`{n['cacheNodeType']}` | `{n['preferredAvailabilityZone']}` | {n['status']} |"
        )
    lines.append("")

    lines.append("## 6. Recent 15-Minute CloudWatch Snapshot (60s Period)")
    lines.append("")
    lines.append("| Metric | Points | Min | Avg | Max | Sum | Latest |")
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
    for qid, m in data["metrics60s"].items():
        s = m["summary"]
        if s["count"] == 0:
            continue
        lines.append(
            f"| {m['label']} | {s['count']} | {fmt_val(s['min'])} | {fmt_val(s['avg'])} | "
            f"{fmt_val(s['max'])} | {fmt_val(s['sum'])} | {fmt_val(s['latest'])} |"
        )
    lines.append("")
    return "\n".join(lines)


def render_window_md(data: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append(f"# AWS CloudWatch & ECS Window Evidence (`{data['label']}`)")
    lines.append("")
    lines.append(f"- **Window (UTC):** `{data['windowUtc']['start']}` -> `{data['windowUtc']['end']}` (period={data['periodSeconds']}s)")
    lines.append(f"- **Collected At (UTC):** `{data['collectedAtUtc']}`")
    lines.append(f"- **Profile / Region / Account:** `{data['profile']}` / `{data['region']}` / `{data['accountMasked']}`")
    lines.append("")

    lines.append("## 1. Time Coverage & Data Completeness Validation")
    lines.append("")
    cov_summary = data.get("coverageValidation", {})
    lines.append(
        f"- **Expected {data['periodSeconds']}s Buckets:** `{cov_summary.get('expectedBuckets', 'n/a')}` "
        f"(`{data['windowUtc']['start']}` inclusive -> `{data['windowUtc']['end']}` exclusive)"
    )
    lines.append(
        f"- **Metrics by Coverage Status:** complete=`{cov_summary.get('completeCount', 0)}`, "
        f"partial=`{cov_summary.get('partialCount', 0)}`, "
        f"no_datapoints (sparse/zero-event or not emitted)=`{cov_summary.get('noDatapointsCount', 0)}`"
    )
    if cov_summary.get("partialMetrics"):
        lines.append("- **Partial-Coverage Metrics:**")
        for pm in cov_summary["partialMetrics"]:
            lines.append(
                f"  - `{pm['id']}` ({pm['label']}): {pm['actualPoints']}/{pm['expectedBuckets']} points "
                f"({pm['coveragePct']}%), range=`{pm['firstTsUtc']}`..`{pm['lastTsUtc']}`, "
                f"missing={pm['missingBucketsCount']} ({', '.join(pm['missingBucketsUtc'][:6])}{'...' if pm['missingBucketsCount'] > 6 else ''})"
            )
    if cov_summary.get("noDatapointMetrics"):
        lines.append(
            "- **No-Datapoint Metrics (CloudWatch sparse/unemitted — distinct from explicit `0`):** "
            + ", ".join(f"`{m}`" for m in cov_summary["noDatapointMetrics"])
        )
    lines.append("")

    lines.append("## 2. Key CloudWatch Metrics (60s Period)")
    lines.append("")
    lines.append("| Metric | Coverage | Points (Zero/NonZero) | First -> Last (UTC) | Min | Avg | Max | Sum |")
    lines.append("| --- | --- | --- | --- | ---: | ---: | ---: | ---: |")
    for qid, m in data["metrics60s"].items():
        s = m["summary"]
        c = m.get("coverage", {})
        rng = f"`{c.get('firstTsUtc')}`..`{c.get('lastTsUtc')}`" if c.get("firstTsUtc") else "no datapoints"
        pts = f"{s['count']}/{c.get('expectedBuckets', '?')} ({s.get('zeroCount', 0)}/{s.get('nonZeroCount', 0)})"
        lines.append(
            f"| {m['label']} | `{c.get('status', 'n/a')}` | {pts} | {rng} | {fmt_val(s['min'])} | {fmt_val(s['avg'])} | "
            f"{fmt_val(s['max'])} | {fmt_val(s['sum'])} |"
        )
    lines.append("")

    diff = data["ecsTaskDiff"]
    lines.append("## 3. ECS Task Changes & Stopped Tasks")
    lines.append("")
    lines.append(f"- **Baseline Compared:** `{diff.get('baselineCapturedAtUtc', 'none')}`")
    lines.append(f"- **Added Running Task IDs:** `{diff.get('addedTaskIds', [])}`")
    lines.append(f"- **Removed Baseline Task IDs:** `{diff.get('removedTaskIds', [])}`")
    lines.append(f"- **Unchanged Running Task IDs:** {len(diff.get('unchangedTaskIds', []))}")
    lines.append(f"- **Stopped Tasks in Window:** {len(data['stoppedTasksInWindow'])}")
    for t in data["stoppedTasksInWindow"]:
        codes = [f"{c['name']}:exit={c.get('exitCode')}" for c in t.get("containers", [])]
        lines.append(
            f"  - `{t['taskId']}` (`{t['group']}`): started=`{t['startedAtUtc']}` stopped=`{t['stoppedAtUtc']}` "
            f"stopCode=`{t['stopCode']}` reason=`{t['stoppedReason']}` containers=[{', '.join(codes)}]"
        )
    lines.append("")

    lines.append("## 4. Scale Events & ECS Service Events in Window")
    lines.append("")
    lines.append(f"- **Application Auto Scaling Activities in Window:** {len(data['scalingActivitiesInWindow'])}")
    for a in data["scalingActivitiesInWindow"]:
        lines.append(
            f"  - `{a['startTimeUtc']}` | `{a['resourceId']}` | `{a['statusCode']}` | {a['description']}"
        )
    lines.append(f"- **ECS Service Events in Window:** {len(data['ecsEventsInWindow'])}")
    for e in data["ecsEventsInWindow"]:
        lines.append(f"  - `{e['createdAtUtc']}` | `{e['serviceName']}` | {e['message']}")
    lines.append(f"- **CloudWatch Alarm History Items in Window:** {len(data['alarmHistoryInWindow'])}")
    for h in data["alarmHistoryInWindow"]:
        lines.append(f"  - `{h['timestampUtc']}` | `{h['alarmName']}` | `{h['historyItemType']}` | {h['historySummary']}")
    lines.append("")

    lines.append("## 5. Post-Window Live State Snapshot")
    lines.append("")
    lines.append("| Service | Desired | Running | Pending |")
    lines.append("| --- | ---: | ---: | ---: |")
    for s in data["ecsSnapshot"]["services"]:
        lines.append(f"| `{s['serviceName']}` | {s['desiredCount']} | {s['runningCount']} | {s['pendingCount']} |")
    lines.append("")
    lines.append("| Target Group | Total | States |")
    lines.append("| --- | ---: | --- |")
    for tg in data["albSnapshot"]["targetGroups"]:
        states_str = ", ".join(f"{k}={v}" for k, v in sorted(tg["targetCountsByState"].items()))
        lines.append(f"| `{tg['name']}` | {tg['totalTargets']} | {states_str} |")
    lines.append("")
    return "\n".join(lines)


def write_sanitized(path: Path, content: str, account_id: str) -> None:
    cleaned = sanitize_text(content, account_id=account_id)
    assert_sanitized(cleaned, account_id=account_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(cleaned, encoding="utf-8")


def cmd_baseline(args: argparse.Namespace) -> int:
    aws = AwsClient(args.profile, args.region)
    acct_id, acct_masked = verify_account(aws, expected_suffix=args.expected_account_suffix)
    now = utc_now()
    lookback_start = now - dt.timedelta(minutes=args.lookback_minutes)

    ecs = collect_ecs_state(aws, args.cluster)
    alb = collect_alb_state(aws, args.alb_name)
    aas = collect_autoscaling_state(aws, args.cluster)
    rds = collect_rds_state(aws, args.rds_id)
    valkey = collect_valkey_state(aws, args.valkey_rg)

    svc_names = [s["serviceName"] for s in ecs["services"]]
    tg_dims = {tg["name"]: tg["dimension"] for tg in alb["targetGroups"]}
    queries = build_metric_queries(
        cluster=args.cluster,
        service_names=svc_names,
        alb_dim=alb["dimension"],
        tg_dims=tg_dims,
        rds_id=args.rds_id,
        valkey_cluster_ids=valkey["memberClusters"],
        period=60,
    )
    metrics = query_metric_data(aws, queries, lookback_start, now)

    payload = sanitize_obj(
        {
            "kind": "baseline",
            "capturedAtUtc": to_utc_iso(now),
            "profile": args.profile,
            "region": args.region,
            "accountMasked": acct_masked,
            "metricWindowUtc": {"start": to_utc_iso(lookback_start), "end": to_utc_iso(now)},
            "periodSeconds": 60,
            "ecs": ecs,
            "alb": alb,
            "autoscaling": aas,
            "rds": rds,
            "valkey": valkey,
            "metrics60s": metrics,
        },
        account_id=acct_id,
    )

    out_dir = Path(args.out_dir)
    json_path = out_dir / "baseline.json"
    md_path = out_dir / "baseline.md"
    write_sanitized(json_path, json.dumps(payload, indent=2) + "\n", acct_id)
    write_sanitized(md_path, render_baseline_md(payload) + "\n", acct_id)

    print(f"Baseline saved:\n  JSON: {json_path}\n  MD:   {md_path}")
    return 0


def in_window(ts_iso: str | None, start_utc: dt.datetime, end_utc: dt.datetime) -> bool:
    if not ts_iso:
        return False
    try:
        t = parse_utc(ts_iso)
    except ValueError:
        return False
    return start_utc <= t <= end_utc


def cmd_window(args: argparse.Namespace) -> int:
    aws = AwsClient(args.profile, args.region)
    acct_id, acct_masked = verify_account(aws, expected_suffix=args.expected_account_suffix)
    start_utc = parse_utc(args.start)
    end_utc = parse_utc(args.end)
    if end_utc <= start_utc:
        raise RuntimeError("--end must be strictly after --start")
    now = utc_now()

    label = args.label
    if not label:
        label = f"{start_utc.strftime('%Y%m%dT%H%M%SZ')}_to_{end_utc.strftime('%Y%m%dT%H%M%SZ')}"
    label = re.sub(r"[^A-Za-z0-9._-]", "_", label)

    ecs = collect_ecs_state(aws, args.cluster)
    alb = collect_alb_state(aws, args.alb_name)
    aas = collect_autoscaling_state(aws, args.cluster)
    rds = collect_rds_state(aws, args.rds_id)
    valkey = collect_valkey_state(aws, args.valkey_rg)

    svc_names = [s["serviceName"] for s in ecs["services"]]
    tg_dims = {tg["name"]: tg["dimension"] for tg in alb["targetGroups"]}
    queries = build_metric_queries(
        cluster=args.cluster,
        service_names=svc_names,
        alb_dim=alb["dimension"],
        tg_dims=tg_dims,
        rds_id=args.rds_id,
        valkey_cluster_ids=valkey["memberClusters"],
        period=args.period,
    )
    metrics = query_metric_data(aws, queries, start_utc, end_utc, period=args.period)

    complete_cnt = 0
    partial_list = []
    no_dp_list = []
    expected_buckets = 0
    for qid, m in metrics.items():
        c = m["coverage"]
        expected_buckets = c["expectedBuckets"]
        if c["status"] == "complete":
            complete_cnt += 1
        elif c["status"] == "partial":
            partial_list.append(
                {
                    "id": qid,
                    "label": m["label"],
                    "actualPoints": c["actualPoints"],
                    "expectedBuckets": c["expectedBuckets"],
                    "coveragePct": c["coveragePct"],
                    "firstTsUtc": c["firstTsUtc"],
                    "lastTsUtc": c["lastTsUtc"],
                    "missingBucketsCount": c["missingBucketsCount"],
                    "missingBucketsUtc": c["missingBucketsUtc"],
                }
            )
        else:
            no_dp_list.append(qid)

    coverage_validation = {
        "expectedBuckets": expected_buckets,
        "completeCount": complete_cnt,
        "partialCount": len(partial_list),
        "noDatapointsCount": len(no_dp_list),
        "partialMetrics": partial_list,
        "noDatapointMetrics": no_dp_list,
    }

    # Task diff against baseline.json if present
    baseline_path = Path(args.baseline) if args.baseline else Path(args.out_dir) / "baseline.json"
    baseline_task_ids: set[str] = set()
    baseline_captured: str | None = None
    if baseline_path.exists():
        bdata = json.loads(baseline_path.read_text(encoding="utf-8"))
        baseline_captured = bdata.get("capturedAtUtc")
        baseline_task_ids = {t["taskId"] for t in bdata.get("ecs", {}).get("runningTasks", [])}

    current_task_ids = {t["taskId"] for t in ecs["runningTasks"]}
    task_diff = {
        "baselineCapturedAtUtc": baseline_captured,
        "baselineTaskIds": sorted(baseline_task_ids),
        "currentRunningTaskIds": sorted(current_task_ids),
        "addedTaskIds": sorted(current_task_ids - baseline_task_ids) if baseline_captured else [],
        "removedTaskIds": sorted(baseline_task_ids - current_task_ids) if baseline_captured else [],
        "unchangedTaskIds": sorted(current_task_ids & baseline_task_ids) if baseline_captured else [],
    }

    stopped_in_window = [
        t
        for t in ecs["stoppedTasks"]
        if in_window(t.get("stoppedAtUtc"), start_utc, end_utc)
        or in_window(t.get("startedAtUtc"), start_utc, end_utc)
    ]

    ecs_events_in_window = []
    for s in ecs["services"]:
        for e in s.get("recentEvents", []):
            if in_window(e.get("createdAtUtc"), start_utc, end_utc):
                ecs_events_in_window.append({"serviceName": s["serviceName"], **e})
    ecs_events_in_window.sort(key=lambda x: x.get("createdAtUtc") or "")

    scaling_in_window = [
        a
        for a in aas["recentScalingActivities"]
        if in_window(a.get("startTimeUtc"), start_utc, end_utc)
        or in_window(a.get("endTimeUtc"), start_utc, end_utc)
    ]

    alarm_history_in_window = []
    for al in aas["cloudWatchAlarms"]:
        hist = aws.call(
            "cloudwatch",
            "describe-alarm-history",
            "--alarm-name",
            al["alarmName"],
            "--start-date",
            to_utc_iso(start_utc) or "",
            "--end-date",
            to_utc_iso(end_utc) or "",
            "--max-records",
            "50",
            allow_error=True,
        )
        for item in hist.get("AlarmHistoryItems", []):
            alarm_history_in_window.append(
                {
                    "alarmName": item.get("AlarmName"),
                    "timestampUtc": to_utc_iso(item.get("Timestamp")),
                    "historyItemType": item.get("HistoryItemType"),
                    "historySummary": item.get("HistorySummary"),
                }
            )
    alarm_history_in_window.sort(key=lambda x: x.get("timestampUtc") or "")

    payload = sanitize_obj(
        {
            "kind": "window",
            "label": label,
            "collectedAtUtc": to_utc_iso(now),
            "profile": args.profile,
            "region": args.region,
            "accountMasked": acct_masked,
            "windowUtc": {"start": to_utc_iso(start_utc), "end": to_utc_iso(end_utc)},
            "periodSeconds": args.period,
            "coverageValidation": coverage_validation,
            "metrics60s": metrics,
            "ecsTaskDiff": task_diff,
            "stoppedTasksInWindow": stopped_in_window,
            "ecsEventsInWindow": ecs_events_in_window,
            "scalingActivitiesInWindow": scaling_in_window,
            "alarmHistoryInWindow": alarm_history_in_window,
            "ecsSnapshot": ecs,
            "albSnapshot": alb,
            "autoscalingSnapshot": aas,
            "rdsSnapshot": rds,
            "valkeySnapshot": valkey,
        },
        account_id=acct_id,
    )

    out_dir = Path(args.out_dir)
    json_path = out_dir / f"window-{label}.json"
    md_path = out_dir / f"window-{label}.md"
    write_sanitized(json_path, json.dumps(payload, indent=2) + "\n", acct_id)
    write_sanitized(md_path, render_window_md(payload) + "\n", acct_id)

    print(f"Window evidence saved:\n  JSON: {json_path}\n  MD:   {md_path}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Collect read-only AWS CloudWatch/ECS evidence.")
    p.add_argument("--profile", default=DEFAULT_PROFILE)
    p.add_argument("--region", default=DEFAULT_REGION)
    p.add_argument("--expected-account-suffix", default="4773")
    p.add_argument("--cluster", default=DEFAULT_CLUSTER)
    p.add_argument("--alb-name", default=DEFAULT_ALB_NAME)
    p.add_argument("--rds-id", default=DEFAULT_RDS_ID)
    p.add_argument("--valkey-rg", default=DEFAULT_VALKEY_RG)
    p.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR))

    sub = p.add_subparsers(dest="command", required=True)

    b = sub.add_parser("baseline", help="Capture live UTC baseline snapshot")
    b.add_argument("--lookback-minutes", type=int, default=15)
    b.set_defaults(func=cmd_baseline)

    w = sub.add_parser("window", help="Collect 60s metrics & events over an exact UTC window")
    w.add_argument("--start", required=True, help="Window start in UTC ISO-8601 (e.g. 2026-12-13T03:00:00Z)")
    w.add_argument("--end", required=True, help="Window end in UTC ISO-8601 (e.g. 2026-12-13T03:15:00Z)")
    w.add_argument("--label", default="", help="Optional label for output files")
    w.add_argument("--period", type=int, default=60, help="CloudWatch metric period in seconds (default: 60)")
    w.add_argument("--baseline", default="", help="Optional path to baseline.json for task ID diff")
    w.set_defaults(func=cmd_window)

    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
