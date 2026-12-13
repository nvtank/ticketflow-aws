#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE_DIR="/dev/shm/tick-preview/booking-monitor"
PROM_DIR="$BASE_DIR/prometheus"
GRAF_DIR="$BASE_DIR/grafana"
LOG_DIR="$BASE_DIR/logs"

EXPORTER_PORT="${EXPORTER_PORT:-19191}"
PROM_PORT="${PROM_PORT:-19090}"
GRAF_PORT="${GRAF_PORT:-13300}"

PROM_IMAGE="prom/prometheus:v3.5.0"
GRAF_IMAGE="grafana/grafana:12.2.0"
PROM_CONTAINER="booking-monitor-prometheus"
GRAF_CONTAINER="booking-monitor-grafana"
EXPORTER_PID_FILE="$BASE_DIR/exporter.pid"

write_configs() {
  mkdir -p \
    "$PROM_DIR/data" \
    "$GRAF_DIR/data" \
    "$GRAF_DIR/provisioning/datasources" \
    "$GRAF_DIR/provisioning/dashboards" \
    "$GRAF_DIR/dashboards" \
    "$LOG_DIR"

  # Ensure container UIDs (nobody=65534 for prom, grafana=472 for grafana) can write in tmpfs
  chmod 0777 "$PROM_DIR/data" "$GRAF_DIR/data"

  cat > "$PROM_DIR/prometheus.yml" <<EOF
global:
  scrape_interval: 2s
  evaluation_interval: 2s

scrape_configs:
  - job_name: 'booking-test-exporter'
    scrape_interval: 2s
    scrape_timeout: 1500ms
    static_configs:
      - targets: ['127.0.0.1:${EXPORTER_PORT}']
        labels:
          service: 'booking-test-exporter'
          env: 'isolated-local'
EOF

  cat > "$GRAF_DIR/provisioning/datasources/prometheus.yml" <<EOF
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    uid: prometheus-local
    access: proxy
    url: http://127.0.0.1:${PROM_PORT}
    isDefault: true
    editable: false
    jsonData:
      timeInterval: "2s"
EOF

  cat > "$GRAF_DIR/provisioning/dashboards/dashboards.yml" <<EOF
apiVersion: 1
providers:
  - name: 'booking-2000'
    orgId: 1
    folder: ''
    type: file
    disableDeletion: true
    editable: false
    options:
      path: /etc/grafana/dashboards
EOF

  cp "$SCRIPT_DIR"/dashboards/booking-*.json "$GRAF_DIR/dashboards/"
}

start_exporter() {
  if [[ -f "$EXPORTER_PID_FILE" ]] && kill -0 "$(cat "$EXPORTER_PID_FILE")" 2>/dev/null; then
    echo "Exporter already running (pid $(cat "$EXPORTER_PID_FILE"))"
    return 0
  fi
  EXPORTER_PORT="$EXPORTER_PORT" \
  EXPORTER_INGEST_LOG="$BASE_DIR/ingest.ndjson" \
    nohup node "$SCRIPT_DIR/exporter.cjs" > "$LOG_DIR/exporter.log" 2>&1 < /dev/null &
  echo $! > "$EXPORTER_PID_FILE"
  for _ in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:${EXPORTER_PORT}/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done
  echo "ERROR: Exporter failed to start on 127.0.0.1:${EXPORTER_PORT}" >&2
  exit 1
}

start_prometheus() {
  docker rm -f "$PROM_CONTAINER" >/dev/null 2>&1 || true
  docker run -d --rm \
    --name "$PROM_CONTAINER" \
    --network host \
    -v "$PROM_DIR/prometheus.yml:/etc/prometheus/prometheus.yml:ro" \
    -v "$PROM_DIR/data:/prometheus" \
    "$PROM_IMAGE" \
    --config.file=/etc/prometheus/prometheus.yml \
    --storage.tsdb.path=/prometheus \
    --storage.tsdb.retention.time=6h \
    --web.listen-address="127.0.0.1:${PROM_PORT}" \
    --web.enable-lifecycle >/dev/null

  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${PROM_PORT}/-/ready" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  echo "ERROR: Prometheus failed to become ready on 127.0.0.1:${PROM_PORT}" >&2
  exit 1
}

start_grafana() {
  docker rm -f "$GRAF_CONTAINER" >/dev/null 2>&1 || true
  # Ephemeral random admin password kept only in container env (never printed/saved);
  # Viewer anonymous access is enabled on 127.0.0.1-only loopback for headless screenshots.
  local ephemeral_pw
  ephemeral_pw="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"

  docker run -d --rm \
    --name "$GRAF_CONTAINER" \
    --network host \
    -e "GF_SERVER_HTTP_ADDR=127.0.0.1" \
    -e "GF_SERVER_HTTP_PORT=${GRAF_PORT}" \
    -e "GF_SECURITY_ADMIN_USER=admin" \
    -e "GF_SECURITY_ADMIN_PASSWORD=${ephemeral_pw}" \
    -e "GF_AUTH_ANONYMOUS_ENABLED=true" \
    -e "GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer" \
    -e "GF_AUTH_DISABLE_LOGIN_FORM=false" \
    -e "GF_USERS_ALLOW_SIGN_UP=false" \
    -e "GF_ANALYTICS_REPORTING_ENABLED=false" \
    -e "GF_ANALYTICS_CHECK_FOR_UPDATES=false" \
    -e "GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false" \
    -e "GF_LOG_MODE=console" \
    -e "GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/etc/grafana/dashboards/booking-2000.json" \
    -v "$GRAF_DIR/data:/var/lib/grafana" \
    -v "$GRAF_DIR/provisioning:/etc/grafana/provisioning:ro" \
    -v "$GRAF_DIR/dashboards:/etc/grafana/dashboards:ro" \
    "$GRAF_IMAGE" >/dev/null

  for _ in $(seq 1 40); do
    if curl -fsS "http://127.0.0.1:${GRAF_PORT}/api/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  echo "ERROR: Grafana failed to become ready on 127.0.0.1:${GRAF_PORT}" >&2
  exit 1
}

stop_all() {
  docker rm -f "$GRAF_CONTAINER" "$PROM_CONTAINER" >/dev/null 2>&1 || true
  if [[ -f "$EXPORTER_PID_FILE" ]]; then
    local pid
    pid="$(cat "$EXPORTER_PID_FILE")"
    kill "$pid" 2>/dev/null || true
    rm -f "$EXPORTER_PID_FILE"
  fi
}

reset_tsdb() {
  curl -fsS -X POST "http://127.0.0.1:${EXPORTER_PORT}/reset" >/dev/null 2>&1 || true
  rm -f "$BASE_DIR/ingest.ndjson"
  docker rm -f "$PROM_CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$PROM_DIR/data"
  mkdir -p "$PROM_DIR/data"
  chmod 0777 "$PROM_DIR/data"
  start_prometheus
}

status_all() {
  echo "=== Exporter (127.0.0.1:${EXPORTER_PORT}) ==="
  curl -fsS "http://127.0.0.1:${EXPORTER_PORT}/health" || echo "DOWN"
  echo ""
  echo "=== Prometheus (127.0.0.1:${PROM_PORT}) ==="
  curl -fsS "http://127.0.0.1:${PROM_PORT}/-/ready" || echo "DOWN"
  echo ""
  echo "=== Grafana (127.0.0.1:${GRAF_PORT}) ==="
  curl -fsS "http://127.0.0.1:${GRAF_PORT}/api/health" || echo "DOWN"
  echo ""
}

case "${1:-}" in
  start)
    write_configs
    start_exporter
    start_prometheus
    start_grafana
    status_all
    ;;
  stop)
    stop_all
    echo "Stopped booking-monitor stack."
    ;;
  reset-tsdb)
    reset_tsdb
    status_all
    ;;
  status)
    status_all
    ;;
  *)
    echo "Usage: $0 {start|stop|status|reset-tsdb}" >&2
    exit 1
    ;;
esac
