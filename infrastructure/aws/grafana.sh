#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export AWS_PROFILE="${AWS_PROFILE:-tixflow}" AWS_REGION=ap-southeast-1 AWS_PAGER=""
instance=$(terraform output -raw monitor)
if [[ ${1:-} == "session" ]]; then
  exec aws ssm start-session --target "$instance"
fi
echo 'Grafana dashboard http://localhost:3300/d/tixflow'
exec aws ssm start-session --target "$instance" --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["3300"]}'
