"""Read-only CloudWatch widget export for the December booking validation."""
import argparse
import base64
import json
import re
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "docs/evidence/booking-2000/aws"
REGION = "ap-southeast-1"

def export(name, widget):
    data = subprocess.check_output([
        "aws", "cloudwatch", "get-metric-widget-image", "--metric-widget",
        json.dumps(dict(region=REGION, width=1280, height=520, timezone="+0700",
                        period=60, view="timeSeries", **widget)),
        "--profile", "tixflow", "--region", REGION,
        "--query", "MetricWidgetImage", "--output", "text"
    ])
    image = base64.b64decode(data)
    if not image.startswith(b"\x89PNG"):
        raise ValueError("Invalid CloudWatch response")
    (OUT / f"{name}-cloudwatch.png").write_bytes(image)

def web():
    alb = json.loads((OUT / "baseline.json").read_text())["alb"]
    lb = ["LoadBalancer", alb["dimension"]]
    metrics = [["AWS/ApplicationELB", "RequestCount", *lb, {"stat":"Sum","label":"Requests / minute"}]]
    for group in alb["targetGroups"]:
        metrics.append(["AWS/ApplicationELB","HealthyHostCount",*lb,"TargetGroup",group["dimension"],
                        {"stat":"Minimum","yAxis":"right","label": group["name"]+" healthy (min)"}])
    export("web",dict(title="TickFlow  |  ALB traffic and health  |  13 Dec 2026 (UTC+7)",
                      start="2026-12-13T03:20:00Z",end="2026-12-13T03:27:00Z",
                      metrics=metrics,yAxis={"left":{"min":0},"right":{"min":0,"max":3}}))

def scale(name, end):
    if not re.fullmatch("tix-perf-[a-f0-9]{6}",name):
        raise ValueError("Expected a temporary ECS test service")
    export("scaling",dict(title=f"{name}  |  Fargate CPU  |  13 Dec 2026 (UTC+7)",
                           start="2026-12-13T03:16:00Z",end=end,
                           metrics=[["AWS/ECS","CPUUtilization","ClusterName","tixflow72",
                                     "ServiceName",name,{"stat":"Average","label":"Mean CPU (%)"}]],
                           annotations={"horizontal":[{"label":"Target 55%","value":55}]},
                           yAxis={"left":{"min":0,"max":105}}))
if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--service")
    parser.add_argument("--end")
    args=parser.parse_args()
    if args.service and args.end:
        scale(args.service,args.end)
    else:
        web()
