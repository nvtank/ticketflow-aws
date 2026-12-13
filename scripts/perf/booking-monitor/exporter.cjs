#!/usr/bin/env node
'use strict';

/**
 * Test-only local Prometheus exporter for isolated booking-2000 workloads.
 *
 * Binds strictly to 127.0.0.1:19191 (no public access).
 * Ingests timestamped flat (or nested) JSON numeric key:value metrics via POST /metrics
 * (no IDs, no secrets) and exposes Prometheus text exposition format via GET /metrics.
 *
 * Preserves exact sanitized metric names prefixed with queue_, room_, race_, or booking_test_.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const HOST = '127.0.0.1';
const PORT = Number(process.env.EXPORTER_PORT || 19191);
const MAX_BODY_BYTES = 256 * 1024;
const ALLOWED_WORKLOADS = new Set(['queue', 'room', 'socket', 'race', 'funnel', 'general']);
const KNOWN_PREFIXES = ['queue_', 'room_', 'race_', 'funnel_', 'booking_test_'];
const RESERVED_KEYS = new Set(['workload', 'timestamp', 'ts', 'metrics']);
const INGEST_LOG_PATH =
  process.env.EXPORTER_INGEST_LOG ||
  '/dev/shm/tick-preview/booking-monitor/ingest.ndjson';

// Map key: `${metricName}|${workload}` -> { metricName, workload, value, updatedAtMs }
const seriesStore = new Map();
// Map workload -> { count, lastTimestampMs }
const workloadStats = new Map();
let totalIngests = 0;
let totalRejectedFields = 0;
const startedAtMs = Date.now();

function sanitizeWorkload(raw) {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'socket') return 'room';
  return ALLOWED_WORKLOADS.has(norm) ? norm : null;
}

function inferWorkloadFromKey(metricName, explicitWorkload) {
  if (metricName.startsWith('queue_')) return 'queue';
  if (metricName.startsWith('room_')) return 'room';
  if (metricName.startsWith('race_')) return 'race';
  if (metricName.startsWith('funnel_')) return 'funnel';
  return explicitWorkload || 'general';
}

function sanitizeMetricName(rawKey) {
  if (typeof rawKey !== 'string') return null;
  let key = rawKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (!key || key.length > 96) return null;
  if (/(password|passwd|secret|cookie|email|phone|user_id|session_id|order_id|booking_id|jwt|apikey|api_key)/.test(key)) {
    return null;
  }
  if (!KNOWN_PREFIXES.some((p) => key.startsWith(p))) {
    key = 'booking_test_' + key;
  }
  if (!/^[a-z_:][a-z0-9_:]*$/.test(key)) return null;
  return key;
}

function parseTimestampMs(raw) {
  if (raw === undefined || raw === null) return Date.now();
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum)) {
      return asNum < 1e12 ? Math.round(asNum * 1000) : Math.round(asNum);
    }
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function appendIngestLog(record) {
  if (!INGEST_LOG_PATH) return;
  try {
    fs.mkdirSync(path.dirname(INGEST_LOG_PATH), { recursive: true });
    fs.appendFileSync(INGEST_LOG_PATH, JSON.stringify(record) + '\n', { mode: 0o600 });
  } catch {
    // Non-fatal
  }
}

function renderPrometheusMetrics() {
  const lines = [];
  lines.push('# HELP booking_test_exporter_up 1 if the local booking test Prometheus exporter is running.');
  lines.push('# TYPE booking_test_exporter_up gauge');
  lines.push('booking_test_exporter_up 1');

  lines.push('# HELP booking_test_exporter_uptime_seconds Seconds since the local booking test exporter started.');
  lines.push('# TYPE booking_test_exporter_uptime_seconds gauge');
  lines.push(`booking_test_exporter_uptime_seconds ${((Date.now() - startedAtMs) / 1000).toFixed(3)}`);

  lines.push('# HELP booking_test_ingest_events_total Total POST /metrics payloads ingested per workload.');
  lines.push('# TYPE booking_test_ingest_events_total counter');
  for (const [wl, st] of [...workloadStats.entries()].sort()) {
    lines.push(`booking_test_ingest_events_total{workload="${wl}"} ${st.count}`);
  }

  lines.push('# HELP booking_test_last_ingest_timestamp_seconds Unix timestamp (seconds) of the last ingested payload per workload.');
  lines.push('# TYPE booking_test_last_ingest_timestamp_seconds gauge');
  for (const [wl, st] of [...workloadStats.entries()].sort()) {
    lines.push(`booking_test_last_ingest_timestamp_seconds{workload="${wl}"} ${(st.lastTimestampMs / 1000).toFixed(3)}`);
  }

  const byMetric = new Map();
  for (const entry of seriesStore.values()) {
    if (!byMetric.has(entry.metricName)) {
      byMetric.set(entry.metricName, []);
    }
    byMetric.get(entry.metricName).push(entry);
  }

  for (const [metricName, entries] of [...byMetric.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const promType = metricName.endsWith('_total') ? 'counter' : 'gauge';
    lines.push(`# HELP ${metricName} Ingested numeric metric from isolated booking-2000 test workload.`);
    lines.push(`# TYPE ${metricName} ${promType}`);
    entries.sort((a, b) => a.workload.localeCompare(b.workload));
    for (const e of entries) {
      lines.push(`${metricName}{workload="${e.workload}"} ${e.value}`);
    }
  }

  return lines.join('\n') + '\n';
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function handlePostMetrics(req, res) {
  let bytes = 0;
  const chunks = [];

  req.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (res.writableEnded) return;
    let payload;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return sendJson(res, 400, { ok: false, error: 'JSON body must be an object' });
    }

    const explicitWorkload = sanitizeWorkload(payload.workload);
    const tsRaw = payload.timestamp !== undefined ? payload.timestamp : payload.ts;
    const timestampMs = parseTimestampMs(tsRaw);
    if (timestampMs === null) {
      return sendJson(res, 400, { ok: false, error: 'Invalid timestamp (use ISO-8601 UTC or Unix epoch ms/s)' });
    }

    const sourceMap =
      payload.metrics && typeof payload.metrics === 'object' && !Array.isArray(payload.metrics)
        ? payload.metrics
        : payload;

    const accepted = {};
    const touchedWorkloads = new Set();
    let rejected = 0;

    for (const [rawKey, rawVal] of Object.entries(sourceMap)) {
      if (sourceMap === payload && RESERVED_KEYS.has(rawKey)) continue;
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        rejected++;
        continue;
      }
      const metricName = sanitizeMetricName(rawKey);
      if (!metricName) {
        rejected++;
        continue;
      }
      const workload = inferWorkloadFromKey(metricName, explicitWorkload);
      seriesStore.set(`${metricName}|${workload}`, {
        metricName,
        workload,
        value: rawVal,
        updatedAtMs: timestampMs,
      });
      accepted[metricName] = rawVal;
      touchedWorkloads.add(workload);
    }

    const acceptedKeys = Object.keys(accepted);
    if (acceptedKeys.length === 0) {
      totalRejectedFields += rejected;
      return sendJson(res, 400, {
        ok: false,
        error: 'No valid numeric key:value metrics found in payload',
        rejectedFields: rejected,
      });
    }

    totalIngests++;
    totalRejectedFields += rejected;
    for (const wl of touchedWorkloads) {
      const prev = workloadStats.get(wl) || { count: 0, lastTimestampMs: 0 };
      workloadStats.set(wl, {
        count: prev.count + 1,
        lastTimestampMs: Math.max(prev.lastTimestampMs, timestampMs),
      });
    }

    appendIngestLog({
      tsUtc: new Date(timestampMs).toISOString(),
      workloads: [...touchedWorkloads].sort(),
      metrics: accepted,
    });

    return sendJson(res, 200, {
      ok: true,
      workloads: [...touchedWorkloads].sort(),
      timestampUtc: new Date(timestampMs).toISOString(),
      acceptedCount: acceptedKeys.length,
      rejectedFields: rejected,
      metricNames: acceptedKeys,
    });
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/metrics') {
    const body = renderPrometheusMetrics();
    res.writeHead(200, {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  if (req.method === 'POST' && urlPath === '/metrics') {
    handlePostMetrics(req, res);
    return;
  }

  if (req.method === 'GET' && urlPath === '/health') {
    return sendJson(res, 200, {
      ok: true,
      bind: `${HOST}:${PORT}`,
      seriesCount: seriesStore.size,
      totalIngests,
      totalRejectedFields,
      workloads: [...workloadStats.keys()].sort(),
    });
  }

  if (req.method === 'POST' && urlPath === '/reset') {
    seriesStore.clear();
    workloadStats.clear();
    totalIngests = 0;
    totalRejectedFields = 0;
    return sendJson(res, 200, { ok: true, reset: true });
  }

  return sendJson(res, 404, { ok: false, error: 'Not found' });
});

function hydrateFromIngestLog() {
  if (!INGEST_LOG_PATH || !fs.existsSync(INGEST_LOG_PATH)) return;
  try {
    const raw = fs.readFileSync(INGEST_LOG_PATH, 'utf8').trim();
    if (!raw) return;
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const rec = JSON.parse(line);
      const tsMs = parseTimestampMs(rec.tsUtc) || Date.now();
      const metrics = rec.metrics || {};
      const touched = new Set();
      for (const [k, v] of Object.entries(metrics)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const wl = inferWorkloadFromKey(k, null);
        seriesStore.set(`${k}|${wl}`, { metricName: k, workload: wl, value: v, updatedAtMs: tsMs });
        touched.add(wl);
      }
      if (touched.size > 0) {
        totalIngests++;
        for (const wl of touched) {
          const prev = workloadStats.get(wl) || { count: 0, lastTimestampMs: 0 };
          workloadStats.set(wl, { count: prev.count + 1, lastTimestampMs: Math.max(prev.lastTimestampMs, tsMs) });
        }
      }
    }
  } catch {
    // Non-fatal hydration error
  }
}

hydrateFromIngestLog();

server.listen(PORT, HOST, () => {
  console.log(JSON.stringify({
    event: 'exporter_started',
    bind: `http://${HOST}:${PORT}`,
    endpoints: ['POST /metrics', 'GET /metrics', 'GET /health', 'POST /reset'],
  }));
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
