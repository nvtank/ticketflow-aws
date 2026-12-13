#!/usr/bin/env bash
# Run from a secure workstation. State and generated keys are local secrets.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export AWS_PROFILE="${AWS_PROFILE:?Set the intended AWS profile}"
export AWS_REGION=ap-southeast-1 AWS_DEFAULT_REGION=ap-southeast-1 AWS_PAGER=""
account=$(aws sts get-caller-identity --query Account --output text)
[[ "$account" == "${EXPECTED_ACCOUNT:?Set the expected AWS account number}" ]] || exit 2
export TF_VAR_account="$account"
python3 pack.py
if [[ ! -e keys.auto.tfvars.json ]]; then
  python3 - <<'PY'
import secrets,json
with open('keys.auto.tfvars.json','x') as f:
    json.dump({'keys':{k:secrets.token_hex(32) for k in ('ticket','db','jwt','demo','redis','edge')}},f)
PY
fi
terraform init -input=false
terraform validate
terraform test
plan() {
  terraform plan -input=false -out=demo.tfplan
  terraform show -json demo.tfplan | python3 -c 'import json,sys
p=json.load(sys.stdin)
if any("delete" in r["change"]["actions"] for r in p["resource_changes"]): sys.exit("Refusing replacements/deletions")
if any(r["type"]=="aws_instance" and r["change"]["after"]["instance_type"]!="t3.small" for r in p["resource_changes"]): sys.exit("Check compute cost")'
}
apply_plan() {
  plan
  terraform apply -input=false demo.tfplan
}
case "${1:-plan}" in
  plan) plan ;;
  bootstrap)
    [[ ! -e live.auto.tfvars ]] || exit 2
    apply_plan
    ;;
  build)
    id=$(aws codebuild start-build --project-name tixflow72 --query build.id --output text)
    echo "$id"
    while true; do
      status=$(aws codebuild batch-get-builds --ids "$id" --query 'builds[0].buildStatus' --output text)
      case "$status" in SUCCEEDED) break ;; IN_PROGRESS) sleep 15 ;; *) echo "$status"; exit 1 ;; esac
    done
    aws ecr describe-images --repository-name tixflow72 --image-ids imageTag="$(terraform output -raw tag)" --query 'imageDetails[0].imageDigest'
    ;;
  migrate)
    [[ ! -e live.auto.tfvars ]] || exit 2
    task=$(aws ecs run-task --cluster tixflow72 --task-definition "$(terraform output -raw init_task)" --launch-type FARGATE --network-configuration "$(terraform output -raw init_network)" --query 'tasks[0].taskArn' --output text)
    [[ "$task" == arn:* ]]
    aws ecs wait tasks-stopped --cluster tixflow72 --tasks "$task"
    [[ "$(aws ecs describe-tasks --cluster tixflow72 --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)" == 0 ]]
    echo "$(terraform output -raw tag)" > ../../.local/init-ok
    ;;
  serve)
    [[ "$(cat ../../.local/init-ok)" == "$(terraform output -raw tag)" ]]
    echo 'live = true' > live.auto.tfvars
    apply_plan
    aws ecs wait services-stable --cluster tixflow72 --services web api worker
    site=$(terraform output -raw site)
    curl -fsS "$site/api/v1/health" | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
    curl -fsSL "$site/" -o /dev/null
    echo "$site"
    ;;
  *) exit 2 ;;
esac
