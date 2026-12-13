#!/bin/bash
set -euo pipefail
dnf install -y docker jq
systemctl enable --now docker
install -d /opt/tix/{prom,provisioning/datasources,provisioning/dashboards,boards}
cd /opt/tix
cat > prom/prometheus.yml <<'YAML'
global:
  scrape_interval: 15s
scrape_configs:
  - job_name: tixflow
    file_sd_configs:
      - files: ['/etc/prometheus/targets.json']
        refresh_interval: 30s
YAML
cat > /usr/local/bin/tix-discover <<'SCRIPT'
#!/bin/bash
set -euo pipefail
export AWS_DEFAULT_REGION=ap-southeast-1
cd /opt/tix/prom
tasks=$(aws ecs list-tasks --cluster tixflow72 --query 'taskArns' --output text)
if [[ -n "$tasks" ]]; then
  aws ecs describe-tasks --cluster tixflow72 --tasks $tasks | jq '[.tasks[] | select(.lastStatus=="RUNNING" and (.group=="service:api" or .group=="service:worker")) | {labels:{service:.group}, targets:[.containers[].networkInterfaces[].privateIpv4Address + ":9101"]}]' > targets.tmp
else
  echo '[]' > targets.tmp
fi
mv targets.tmp targets.json
SCRIPT
chmod 755 /usr/local/bin/tix-discover
cat > /etc/systemd/system/tix-discover.service <<'UNIT'
[Service]
Type=oneshot
ExecStart=/usr/local/bin/tix-discover
UNIT
cat > /etc/systemd/system/tix-discover.timer <<'UNIT'
[Timer]
OnBootSec=5s
OnUnitActiveSec=30s
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now tix-discover.timer
cat > provisioning/datasources/aws.yaml <<'YAML'
apiVersion: 1
datasources:
  - name: Prometheus
    uid: tix
    type: prometheus
    access: proxy
    url: http://127.0.0.1:9090
    isDefault: true
  - name: CloudWatch
    type: cloudwatch
    jsonData:
      authType: default
      defaultRegion: ap-southeast-1
YAML
cat > provisioning/dashboards/demo.yaml <<'YAML'
apiVersion: 1
providers:
  - name: TixFlow
    type: file
    options:
      path: /boards
YAML
python3 - <<'PY'
import json
panels=[]
for i,(title,expr) in enumerate([
 ('Healthy targets','sum by(service)(up{job="tixflow"})'),
 ('HTTP requests/s','sum by(status)(rate(tixflow_http_requests_total[2m]))'),
 ('Seat holds/s','sum by(result)(rate(tixflow_holds_total[2m]))'),
 ('Socket.IO connections','sum(tixflow_sockets)')]):
 panels.append(dict(id=i+1,type="timeseries",title=title,gridPos=dict(x=i%2*12,y=i//2*9,w=12,h=9),datasource=dict(type="prometheus",uid="tix"),targets=[dict(expr=expr,refId="A")]))
json.dump(dict(uid="tixflow",title="TixFlow",schemaVersion=39,refresh="15s",panels=panels),open('boards/app.json','w'))
PY
umask 077
echo "GF_SECURITY_ADMIN_PASSWORD=$(openssl rand -hex 24)" > /root/grafana.env
docker run -d --restart always --name prom --network host -v /opt/tix/prom:/etc/prometheus:ro -v metrics:/prometheus prom/prometheus:v3.5.0 --config.file=/etc/prometheus/prometheus.yml --web.listen-address=127.0.0.1:9090 --storage.tsdb.path=/prometheus --storage.tsdb.retention.time=4d --storage.tsdb.retention.size=15GB
docker run -d --restart always --name grafana --network host --env-file /root/grafana.env -e GF_SERVER_HTTP_ADDR=127.0.0.1 -v /opt/tix/provisioning:/etc/grafana/provisioning:ro -v /opt/tix/boards:/boards:ro -v grafana:/var/lib/grafana grafana/grafana:latest
