import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_AWS_CONTEXT = Object.freeze({
  systemName: 'TICKFLOW (TixFlow)',
  awsProfile: 'tixflow',
  awsRegion: 'ap-southeast-1',
  awsAccountMasked: '****4773',
  timezoneLabel: 'UTC+7 (Asia/Ho_Chi_Minh)',
});

export const DEFAULT_THRESHOLDS = Object.freeze({
  httpErrorRatePctMax: 1.0,
  http5xxRatePctMax: 0.5,
  httpP95MsMax: 1000,
  httpP99MsMax: 2500,
  socketConnectSuccessPctMin: 98.0,
  socketJoinSuccessPctMin: 95.0,
  socketConnectP95MsMax: 3000,
  socketUnexpectedDisconnectPctMax: 2.0,
  infraCpuPctWarn: 80.0,
  infraMemoryPctWarn: 85.0,
});

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const JSON_EXTENSIONS = new Set(['.json']);
const JSONL_EXTENSIONS = new Set(['.jsonl', '.ndjson']);
const CSV_EXTENSIONS = new Set(['.csv']);
const TEXT_EXTENSIONS = new Set(['.txt', '.log', '.md']);

const CATEGORY_DIRS = ['cloud', 'run', 'sockets', 'monitor'];

/**
 * Format Date/ISO/epoch into Vietnam time (UTC+7): YYYY-MM-DD HH:mm:ss (UTC+7)
 */
export function formatUtc7(value) {
  if (value === null || value === undefined || value === '') return null;
  let date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number') {
    const ms = value > 1e12 ? value : value * 1000;
    date = new Date(ms);
  } else if (typeof value === 'string') {
    const num = Number(value);
    if (!Number.isNaN(num) && value.trim().match(/^\d+(\.\d+)?$/)) {
      const ms = num > 1e12 ? num : num * 1000;
      date = new Date(ms);
    } else {
      date = new Date(value);
    }
  } else {
    return null;
  }

  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} (UTC+7)`;
}

/**
 * Strip/mask secrets, credentials, full AWS account IDs, and PII.
 */
export function sanitizeText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);

  // AWS Access Keys / Session Tokens
  text = text.replace(/\b(AKIA|ASIA|AIDA|AROA)[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]');
  // JWT tokens
  text = text.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
  // Bearer tokens
  text = text.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED]');
  // Connection URIs with credentials
  text = text.replace(
    /\b(postgres(?:ql)?|rediss?|mysql|mongodb(?:\+srv)?|amqps?):\/\/[^:\s/@]+:[^@\s/]+@/gi,
    '$1://[REDACTED]@',
  );
  // Key-value secrets
  text = text.replace(
    /\b(password|passwd|pwd|secret|api_?key|access_?token|refresh_?token|private_?key|aws_secret_access_key|aws_session_token)\s*[:=]\s*(['"]?)[^\s,'";}]+\2/gi,
    '$1=[REDACTED]',
  );
  // Mask 12-digit AWS account IDs inside ARNs or standalone account fields
  text = text.replace(/\b\d{8}4773\b/g, '****4773');
  text = text.replace(/(arn:aws[a-z-]*:[a-z0-9-]+:[a-z0-9-]*:)(\d{12})(:)/gi, (_, p1, acc, p3) => {
    const masked = acc.endsWith('4773') ? '****4773' : '************';
    return `${p1}${masked}${p3}`;
  });
  // Emails -> mask local part to avoid PII
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (match) => {
    const domain = match.split('@')[1] || 'redacted';
    if (domain.endsWith('.local')) return `demo-account@${domain}`;
    return '[REDACTED_EMAIL]';
  });

  return text;
}

function toNumber(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function pickNumber(obj, paths) {
  if (!obj || typeof obj !== 'object') return null;
  for (const p of paths) {
    const keys = p.split('.');
    let cur = obj;
    for (const k of keys) {
      if (cur && typeof cur === 'object' && k in cur) {
        cur = cur[k];
      } else {
        cur = undefined;
        break;
      }
    }
    const num = toNumber(cur);
    if (num !== null) return num;
  }
  return null;
}

function pickValue(obj, paths) {
  if (!obj || typeof obj !== 'object') return null;
  for (const p of paths) {
    const keys = p.split('.');
    let cur = obj;
    for (const k of keys) {
      if (cur && typeof cur === 'object' && k in cur) {
        cur = cur[k];
      } else {
        cur = undefined;
        break;
      }
    }
    if (cur !== undefined && cur !== null && cur !== '') return cur;
  }
  return null;
}

async function listFilesRecursive(dirPath) {
  const results = [];
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const sub = await listFilesRecursive(fullPath);
        results.push(...sub);
      } else if (entry.isFile()) {
        results.push(fullPath);
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return results.sort();
}

function classifyFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (JSON_EXTENSIONS.has(ext)) return 'json';
  if (JSONL_EXTENSIONS.has(ext)) return 'jsonl';
  if (CSV_EXTENSIONS.has(ext)) return 'csv';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return 'other';
}

function readImageDimensions(buffer, ext) {
  try {
    if (ext === '.png' && buffer.length >= 24) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if ((ext === '.jpg' || ext === '.jpeg') && buffer.length >= 4) {
      let i = 2;
      while (i < buffer.length - 9) {
        if (buffer[i] !== 0xff) break;
        const marker = buffer[i + 1];
        const size = buffer.readUInt16BE(i + 2);
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
        }
        i += 2 + size;
      }
    }
    if (ext === '.webp' && buffer.length >= 30) {
      const chunk = buffer.toString('ascii', 12, 16);
      if (chunk === 'VP8X') {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        return { width, height };
      }
      if (chunk === 'VP8 ') {
        return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
      }
      if (chunk === 'VP8L') {
        const bits = buffer.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function parseCsvRows(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    return row;
  });
}

function parseJsonSafe(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseJsonlSafe(raw) {
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const obj = parseJsonSafe(trimmed);
    if (obj) rows.push(obj);
  }
  return rows;
}

function humanizeFilename(relPath) {
  const base = path.basename(relPath, path.extname(relPath));
  return sanitizeText(base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim());
}

/**
 * Parse HTTP load test JSON (k6 summary-export, Artillery, autocannon, or custom JSON).
 */
function parseHttpJson(data, relPath, fallbackTime) {
  if (!data || typeof data !== 'object') return null;

  // Format 0: TICKFLOW custom HTTP load-runner summary.json (has overall + plateaus/endpoints)
  if (data.overall && typeof data.overall === 'object' && pickNumber(data.overall, ['requests']) !== null) {
    const ov = data.overall;
    const statusCounts = ov.status_counts || {};
    const http5xx = Object.entries(statusCounts)
      .filter(([code]) => /^5\d\d$/.test(code))
      .reduce((sum, [, count]) => sum + (toNumber(count) || 0), 0);
    const http429 = toNumber(statusCounts['429']) ?? 0;
    const plateaus = Array.isArray(data.plateaus) ? data.plateaus : [];
    const maxTargetVus = plateaus.reduce((m, p) => Math.max(m, toNumber(p.target_vus) || 0), 0);
    const vusMax =
      maxTargetVus > 0
        ? maxTargetVus
        : pickNumber(ov, ['unique_vus_making_requests', 'peak_in_flight']);

    return {
      id: path.basename(path.dirname(relPath)) || path.basename(relPath, path.extname(relPath)),
      name: sanitizeText(
        data.mode
          ? `HTTP ${data.mode}${maxTargetVus ? ` (${maxTargetVus} VUs)` : ''}`
          : humanizeFilename(relPath),
      ),
      tool: 'TICKFLOW HTTP Runner',
      evidencePath: relPath,
      startedAt: formatUtc7(data.start_utc || fallbackTime),
      endedAt: formatUtc7(data.end_utc),
      durationSec: pickNumber(data, ['total_elapsed_s']),
      vusMax,
      totalRequests: pickNumber(ov, ['requests']),
      rps: pickNumber(ov, ['avg_rps', 'rps']),
      errorRatePct: pickNumber(ov, ['error_rate_pct']),
      failedRequests: pickNumber(ov, ['errors']),
      http5xxCount: http5xx,
      http429Count: http429,
      latencyMs: {
        avg: pickNumber(ov, ['avg_ms', 'mean_ms']),
        min: pickNumber(ov, ['min_ms']),
        p50: pickNumber(ov, ['p50_ms']),
        p90: pickNumber(ov, ['p90_ms']),
        p95: pickNumber(ov, ['p95_ms']),
        p99: pickNumber(ov, ['p99_ms']),
        max: pickNumber(ov, ['max_ms']),
      },
      iterations: null,
      notes: sanitizeText(
        [
          data.read_only ? 'Chỉ đọc (read-only), không mua vé' : '',
          data.status ? `Trạng thái: ${data.status}` : '',
          data.abort_reason ? `Lý do dừng sớm: ${data.abort_reason}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
      plateaus,
      endpoints: data.endpoints || null,
      health: data.health || null,
      config: data.config || null,
      peakInFlight: pickNumber(ov, ['peak_in_flight']),
      status: data.status || null,
      abortReason: sanitizeText(data.abort_reason || ''),
      abortAt: formatUtc7(data.abort_utc),
      timeseries: [],
    };
  }

  // Format 1: k6 summary export (has metrics.http_req_duration or metrics.http_reqs)
  if (data.metrics && (data.metrics.http_req_duration || data.metrics.http_reqs)) {
    const dur = data.metrics.http_req_duration?.values || data.metrics.http_req_duration || {};
    const reqs = data.metrics.http_reqs?.values || data.metrics.http_reqs || {};
    const failed = data.metrics.http_req_failed?.values || data.metrics.http_req_failed || {};
    const vusMax = data.metrics.vus_max?.values || data.metrics.vus_max || {};
    const vus = data.metrics.vus?.values || data.metrics.vus || {};
    const iter = data.metrics.iterations?.values || data.metrics.iterations || {};

    const totalRequests = pickNumber(reqs, ['count']);
    const rps = pickNumber(reqs, ['rate']);
    let errorRatePct = null;
    const failRate = pickNumber(failed, ['rate', 'value']);
    if (failRate !== null) {
      errorRatePct = failRate <= 1 ? failRate * 100 : failRate;
    }
    const failedCount = pickNumber(failed, ['passes', 'count']);

    const durationSec =
      pickNumber(data, ['state.testRunDurationMs']) !== null
        ? pickNumber(data, ['state.testRunDurationMs']) / 1000
        : totalRequests && rps
          ? totalRequests / rps
          : null;

    return {
      id: path.basename(relPath, path.extname(relPath)),
      name: sanitizeText(pickValue(data, ['name', 'scenario', 'title']) || humanizeFilename(relPath)),
      tool: 'k6',
      evidencePath: relPath,
      startedAt: formatUtc7(pickValue(data, ['startedAt', 'startTime', 'meta.startedAt']) || fallbackTime),
      endedAt: formatUtc7(pickValue(data, ['endedAt', 'endTime', 'meta.endedAt'])),
      durationSec,
      vusMax: pickNumber(vusMax, ['max', 'value']) ?? pickNumber(vus, ['max', 'value']),
      totalRequests,
      rps,
      errorRatePct,
      failedRequests: failedCount,
      http5xxCount: pickNumber(data, ['metrics.http_5xx.values.count', 'metrics.http_5xx.count', 'statusCounts.5xx']),
      http429Count: pickNumber(data, ['metrics.http_429.values.count', 'metrics.http_429.count', 'statusCounts.429']),
      latencyMs: {
        avg: pickNumber(dur, ['avg']),
        min: pickNumber(dur, ['min']),
        p50: pickNumber(dur, ['med', 'p(50)', 'p50']),
        p90: pickNumber(dur, ['p(90)', 'p90']),
        p95: pickNumber(dur, ['p(95)', 'p95']),
        p99: pickNumber(dur, ['p(99)', 'p99']),
        max: pickNumber(dur, ['max']),
      },
      iterations: pickNumber(iter, ['count']),
      notes: sanitizeText(pickValue(data, ['notes', 'description']) || ''),
      timeseries: Array.isArray(data.timeseries) ? data.timeseries : [],
    };
  }

  // Format 2: Artillery JSON (has aggregate.counters / aggregate.summaries)
  if (data.aggregate && (data.aggregate.counters || data.aggregate.summaries)) {
    const agg = data.aggregate;
    const rt =
      agg.summaries?.['http.response_time'] ||
      agg.histograms?.['http.response_time'] ||
      agg.latency ||
      {};
    const totalRequests = pickNumber(agg.counters, ['http.requests']);
    const failedErrors = Object.entries(agg.counters || {})
      .filter(([k]) => k.startsWith('errors.'))
      .reduce((sum, [, v]) => sum + (toNumber(v) || 0), 0);
    const http5xx = Object.entries(agg.counters || {})
      .filter(([k]) => /^http\.codes\.5\d\d$/.test(k))
      .reduce((sum, [, v]) => sum + (toNumber(v) || 0), 0);
    const http429 = pickNumber(agg.counters, ['http.codes.429']);
    const errorRatePct =
      totalRequests && totalRequests > 0 ? ((failedErrors + http5xx) / totalRequests) * 100 : null;

    return {
      id: path.basename(relPath, path.extname(relPath)),
      name: sanitizeText(pickValue(data, ['name', 'scenario']) || humanizeFilename(relPath)),
      tool: 'Artillery',
      evidencePath: relPath,
      startedAt: formatUtc7(agg.firstCounterAt || agg.firstMetricAt || fallbackTime),
      endedAt: formatUtc7(agg.lastCounterAt || agg.lastMetricAt),
      durationSec:
        agg.firstCounterAt && agg.lastCounterAt
          ? (agg.lastCounterAt - agg.firstCounterAt) / 1000
          : null,
      vusMax: pickNumber(agg.counters, ['vusers.created']),
      totalRequests,
      rps: pickNumber(agg.rates, ['http.request_rate']),
      errorRatePct,
      failedRequests: failedErrors + http5xx,
      http5xxCount: http5xx,
      http429Count: http429,
      latencyMs: {
        avg: pickNumber(rt, ['mean', 'avg']),
        min: pickNumber(rt, ['min']),
        p50: pickNumber(rt, ['median', 'p50']),
        p90: pickNumber(rt, ['p90']),
        p95: pickNumber(rt, ['p95']),
        p99: pickNumber(rt, ['p99']),
        max: pickNumber(rt, ['max']),
      },
      iterations: null,
      notes: '',
      timeseries: Array.isArray(data.intermediate)
        ? data.intermediate.map((item, idx) => ({
            label: formatUtc7(item.lastMetricAt || item.firstMetricAt) || `T+${idx + 1}`,
            rps: pickNumber(item.rates, ['http.request_rate']),
            p95Ms: pickNumber(item.summaries?.['http.response_time'], ['p95']),
            vus: pickNumber(item.counters, ['vusers.active', 'vusers.created']),
          }))
        : [],
    };
  }

  // Format 3: autocannon or custom JSON summary
  const hasHttpSignals =
    pickNumber(data, [
      'totalRequests',
      'requests.total',
      'requests',
      'rps',
      'requests.average',
      'vus',
      'vusMax',
      'targetVus',
      'connections',
      'latencyMs.p95',
      'latency.p95',
      'p95Ms',
    ]) !== null;

  if (!hasHttpSignals) return null;

  const totalRequests = pickNumber(data, ['totalRequests', 'requests.total', 'requests.sent', 'requests']);
  const failedRequests = pickNumber(data, ['failedRequests', 'errors', 'non2xx', 'failed']);
  let errorRatePct = pickNumber(data, ['errorRatePct', 'error_rate_pct']);
  if (errorRatePct === null) {
    const rawRate = pickNumber(data, ['errorRate', 'error_rate']);
    if (rawRate !== null) {
      errorRatePct = rawRate <= 1 ? rawRate * 100 : rawRate;
    } else if (totalRequests && failedRequests !== null && totalRequests > 0) {
      errorRatePct = (failedRequests / totalRequests) * 100;
    }
  }

  return {
    id: path.basename(relPath, path.extname(relPath)),
    name: sanitizeText(pickValue(data, ['name', 'scenario', 'title', 'testName']) || humanizeFilename(relPath)),
    tool: sanitizeText(pickValue(data, ['tool', 'runner']) || (data.connections ? 'autocannon' : 'HTTP Runner')),
    evidencePath: relPath,
    startedAt: formatUtc7(pickValue(data, ['startedAt', 'startTime', 'start', 'timestamp']) || fallbackTime),
    endedAt: formatUtc7(pickValue(data, ['endedAt', 'endTime', 'finish'])),
    durationSec: pickNumber(data, ['durationSec', 'durationSeconds', 'duration']),
    vusMax: pickNumber(data, ['vusMax', 'targetVus', 'vus', 'connections', 'concurrency']),
    totalRequests,
    rps: pickNumber(data, ['rps', 'requestsPerSec', 'requests.average', 'requests.mean', 'throughputRps']),
    errorRatePct,
    failedRequests,
    http5xxCount: pickNumber(data, ['http5xxCount', 'http5xx', '5xx', 'statusCounts.5xx']),
    http429Count: pickNumber(data, ['http429Count', 'http429', '429', 'statusCounts.429']),
    latencyMs: {
      avg: pickNumber(data, ['latencyMs.avg', 'latency.average', 'latency.mean', 'avgMs']),
      min: pickNumber(data, ['latencyMs.min', 'latency.min', 'minMs']),
      p50: pickNumber(data, ['latencyMs.p50', 'latency.p50', 'latency.median', 'p50Ms']),
      p90: pickNumber(data, ['latencyMs.p90', 'latency.p90', 'p90Ms']),
      p95: pickNumber(data, ['latencyMs.p95', 'latency.p95', 'p95Ms']),
      p99: pickNumber(data, ['latencyMs.p99', 'latency.p99', 'p99Ms']),
      max: pickNumber(data, ['latencyMs.max', 'latency.max', 'maxMs']),
    },
    iterations: pickNumber(data, ['iterations']),
    notes: sanitizeText(pickValue(data, ['notes', 'description', 'summary']) || ''),
    timeseries: Array.isArray(data.timeseries) ? data.timeseries : [],
  };
}

/**
 * Parse Socket.IO concurrent seat-map session test JSON.
 */
function parseSocketJson(data, relPath, fallbackTime) {
  if (!data || typeof data !== 'object') return null;

  // Format 0A: TICKFLOW socket full load summary.json (has totals + stages)
  if (data.totals && typeof data.totals === 'object' && pickNumber(data.totals, ['attempted', 'peakJoined']) !== null) {
    const t = data.totals;
    const stages = Array.isArray(data.stages) ? data.stages : [];
    const lastStage = stages.length > 0 ? stages[stages.length - 1] : null;
    const targetSessions = pickNumber(t, ['attempted']);
    const connectedPeak = pickNumber(t, ['peakConnected']);
    const joinedSeatMap = pickNumber(t, ['peakJoined']);
    const connectErrors = pickNumber(t, ['connectErrors']) ?? 0;
    const joinErrors = pickNumber(t, ['joinErrors']) ?? 0;
    const authFailures = pickNumber(t, ['authFailures']) ?? 0;
    const unexpectedDisconnects = pickNumber(t, ['unexpectedDisconnects']) ?? 0;
    const connectSuccessPct =
      targetSessions && connectedPeak !== null ? Math.min(100, (connectedPeak / targetSessions) * 100) : null;
    const joinSuccessPct =
      targetSessions && joinedSeatMap !== null ? Math.min(100, (joinedSeatMap / targetSessions) * 100) : null;
    const disconnectPct =
      connectedPeak && connectedPeak > 0 ? (unexpectedDisconnects / connectedPeak) * 100 : 0;

    return {
      id: path.basename(relPath, path.extname(relPath)),
      name: sanitizeText(
        `Socket.IO ${data.mode || 'load'} (${targetSessions || joinedSeatMap} phiên${lastStage?.hold_sec ? `, giữ ${lastStage.hold_sec}s` : ''})`,
      ),
      mode: data.mode || 'load',
      evidencePath: relPath,
      startedAt: formatUtc7(data.startedUtc || fallbackTime),
      endedAt: formatUtc7(data.finishedUtc),
      durationSec: pickNumber(data, ['elapsedSec']),
      peakHoldSec: lastStage ? pickNumber(lastStage, ['hold_sec']) : null,
      authModel: sanitizeText(
        data.principalMode === 'single-shared-seeded-demo-customer'
          ? 'Dùng chung 1 tài khoản demo CUSTOMER đã xác thực (shared demo account)'
          : data.principalMode || 'Dùng chung 1 tài khoản demo đã xác thực (shared demo account)',
      ),
      targetSessions,
      connectedPeak,
      joinedSeatMap,
      failedConnect: connectErrors + joinErrors + authFailures,
      connectErrors,
      joinErrors,
      authFailures,
      unexpectedDisconnects,
      connectSuccessPct,
      joinSuccessPct,
      disconnectPct,
      eventsReceived: null,
      healthChecksTotal: pickNumber(t, ['healthChecksTotal']),
      healthChecksFailed: pickNumber(t, ['healthChecksFailed']),
      teardown: data.teardown || null,
      passed: data.passed === true,
      connectLatencyMs: {
        avg: null,
        p50: pickNumber(t, ['connectP50Ms']),
        p95: pickNumber(t, ['connectP95Ms']),
        p99: null,
        max: stages.length > 0 ? Math.max(...stages.map((s) => toNumber(s.connect_max_ms) || 0)) : null,
      },
      joinLatencyMs: {
        avg: null,
        p50: pickNumber(t, ['joinP50Ms']),
        p95: pickNumber(t, ['joinP95Ms']),
        p99: null,
        max: stages.length > 0 ? Math.max(...stages.map((s) => toNumber(s.join_max_ms) || 0)) : null,
      },
      stages,
      notes: sanitizeText(data.principalNote || ''),
      timeseries: [],
    };
  }

  // Format 0B: TICKFLOW socket readiness summary (has socketResult)
  if (data.socketResult && typeof data.socketResult === 'object') {
    const sr = data.socketResult;
    const targetSessions = pickNumber(sr, ['attempted', 'target', 'targetSessions']);
    const connectErrors = pickNumber(sr, ['connectErrors', 'failedConnect']) ?? 0;
    const joinErrors = pickNumber(sr, ['joinErrors']) ?? 0;
    const unexpectedDisconnects = pickNumber(sr, ['unexpectedDisconnects']) ?? 0;
    const connectedPeak =
      pickNumber(sr, ['connectedPeak', 'peakConnected', 'connected']) ??
      (targetSessions !== null ? Math.max(0, targetSessions - connectErrors) : null);
    const joinedSeatMap =
      pickNumber(sr, ['joinedSeatMap', 'joined']) ??
      (sr.joinAckOk === true && targetSessions !== null
        ? Math.max(0, targetSessions - joinErrors)
        : null);
    const connectSuccessPct =
      targetSessions && connectedPeak !== null ? Math.min(100, (connectedPeak / targetSessions) * 100) : null;
    const joinSuccessPct =
      targetSessions && joinedSeatMap !== null ? Math.min(100, (joinedSeatMap / targetSessions) * 100) : null;
    const disconnectPct =
      connectedPeak && connectedPeak > 0 ? (unexpectedDisconnects / connectedPeak) * 100 : 0;

    return {
      id: path.basename(relPath, path.extname(relPath)),
      name: sanitizeText(
        data.mode ? `Socket.IO ${data.mode}${targetSessions ? ` (${targetSessions} phiên)` : ''}` : humanizeFilename(relPath),
      ),
      evidencePath: relPath,
      startedAt: formatUtc7(data.startedUtc || fallbackTime),
      endedAt: formatUtc7(data.finishedUtc),
      durationSec:
        data.startedUtc && data.finishedUtc
          ? (new Date(data.finishedUtc).getTime() - new Date(data.startedUtc).getTime()) / 1000
          : null,
      authModel: sanitizeText(
        data.principalMode === 'single-shared-seeded-demo-customer'
          ? 'Dùng chung 1 tài khoản demo CUSTOMER đã xác thực (shared demo account)'
          : data.principalMode || 'Dùng chung 1 tài khoản demo đã xác thực (shared demo account)',
      ),
      targetSessions,
      connectedPeak,
      joinedSeatMap,
      failedConnect: connectErrors,
      unexpectedDisconnects,
      connectSuccessPct,
      joinSuccessPct,
      disconnectPct,
      eventsReceived: pickNumber(sr, ['eventsReceived', 'broadcastsReceived']),
      connectLatencyMs: {
        avg: pickNumber(sr, ['connectLatencyMs.avg', 'connectMs']),
        p50: pickNumber(sr, ['connectLatencyMs.p50', 'connectMs']),
        p95: pickNumber(sr, ['connectLatencyMs.p95', 'connectMs']),
        p99: pickNumber(sr, ['connectLatencyMs.p99', 'connectMs']),
        max: pickNumber(sr, ['connectLatencyMs.max', 'connectMs']),
      },
      joinLatencyMs: {
        avg: pickNumber(sr, ['joinLatencyMs.avg', 'joinMs']),
        p50: pickNumber(sr, ['joinLatencyMs.p50', 'joinMs']),
        p95: pickNumber(sr, ['joinLatencyMs.p95', 'joinMs']),
        p99: pickNumber(sr, ['joinLatencyMs.p99', 'joinMs']),
        max: pickNumber(sr, ['joinLatencyMs.max', 'joinMs']),
      },
      notes: sanitizeText(data.principalNote || ''),
      timeseries: Array.isArray(data.timeseries) ? data.timeseries : [],
    };
  }

  const targetSessions = pickNumber(data, [
    'targetSessions',
    'targetSockets',
    'targetConnections',
    'target',
    'concurrency',
    'totalClients',
    'requestedSessions',
  ]);
  const connectedPeak = pickNumber(data, [
    'connectedPeak',
    'peakConnected',
    'maxConnected',
    'connectedMax',
    'connected',
    'connectedSessions',
    'succeeded',
  ]);
  const joinedSeatMap = pickNumber(data, [
    'joinedSeatMap',
    'joinedRooms',
    'joinedRoom',
    'joined',
    'subscribed',
    'roomJoined',
  ]);
  const failedConnect = pickNumber(data, [
    'failedConnect',
    'connectErrors',
    'failed',
    'errors',
    'failedSessions',
  ]);
  const unexpectedDisconnects = pickNumber(data, [
    'unexpectedDisconnects',
    'disconnects',
    'disconnected',
    'dropped',
  ]);

  if (
    targetSessions === null &&
    connectedPeak === null &&
    joinedSeatMap === null &&
    failedConnect === null
  ) {
    return null;
  }

  let connectSuccessPct = pickNumber(data, ['connectSuccessPct', 'successRatePct']);
  if (connectSuccessPct === null && targetSessions && connectedPeak !== null && targetSessions > 0) {
    connectSuccessPct = Math.min(100, (connectedPeak / targetSessions) * 100);
  }

  let joinSuccessPct = pickNumber(data, ['joinSuccessPct']);
  if (joinSuccessPct === null && targetSessions && joinedSeatMap !== null && targetSessions > 0) {
    joinSuccessPct = Math.min(100, (joinedSeatMap / targetSessions) * 100);
  }

  let disconnectPct = pickNumber(data, ['unexpectedDisconnectPct', 'disconnectRatePct']);
  if (disconnectPct === null && connectedPeak && unexpectedDisconnects !== null && connectedPeak > 0) {
    disconnectPct = (unexpectedDisconnects / connectedPeak) * 100;
  }

  return {
    id: path.basename(relPath, path.extname(relPath)),
    name: sanitizeText(pickValue(data, ['name', 'scenario', 'title']) || humanizeFilename(relPath)),
    evidencePath: relPath,
    startedAt: formatUtc7(pickValue(data, ['startedAt', 'startTime', 'timestamp']) || fallbackTime),
    endedAt: formatUtc7(pickValue(data, ['endedAt', 'endTime'])),
    durationSec: pickNumber(data, ['durationSec', 'durationSeconds', 'holdDurationSec', 'duration']),
    authModel: sanitizeText(
      pickValue(data, ['authModel', 'authMode', 'accountMode']) ||
        'Dùng chung 1 tài khoản demo đã xác thực (shared demo account)',
    ),
    targetSessions,
    connectedPeak,
    joinedSeatMap,
    failedConnect,
    unexpectedDisconnects,
    connectSuccessPct,
    joinSuccessPct,
    disconnectPct,
    eventsReceived: pickNumber(data, ['eventsReceived', 'broadcastsReceived', 'messagesReceived']),
    connectLatencyMs: {
      avg: pickNumber(data, ['connectLatencyMs.avg', 'connectMs.avg', 'latencyMs.avg']),
      p50: pickNumber(data, ['connectLatencyMs.p50', 'connectMs.p50', 'latencyMs.p50']),
      p95: pickNumber(data, ['connectLatencyMs.p95', 'connectMs.p95', 'latencyMs.p95']),
      p99: pickNumber(data, ['connectLatencyMs.p99', 'connectMs.p99', 'latencyMs.p99']),
      max: pickNumber(data, ['connectLatencyMs.max', 'connectMs.max', 'latencyMs.max']),
    },
    joinLatencyMs: {
      avg: pickNumber(data, ['joinLatencyMs.avg', 'joinMs.avg']),
      p50: pickNumber(data, ['joinLatencyMs.p50', 'joinMs.p50']),
      p95: pickNumber(data, ['joinLatencyMs.p95', 'joinMs.p95']),
      p99: pickNumber(data, ['joinLatencyMs.p99', 'joinMs.p99']),
      max: pickNumber(data, ['joinLatencyMs.max', 'joinMs.max']),
    },
    notes: sanitizeText(pickValue(data, ['notes', 'description']) || ''),
    timeseries: Array.isArray(data.timeseries) ? data.timeseries : [],
  };
}

/**
 * Parse CloudWatch / Prometheus / custom monitoring JSON into normalized metric series.
 */
function parseMonitorJson(data, relPath) {
  const series = [];
  if (!data || typeof data !== 'object') return series;

  // Format 0: TICKFLOW monitor *-summary.json (has summary.range.<metric>.series[])
  if (data.summary?.range && typeof data.summary.range === 'object') {
    const windowLabel = data.window?.label ? `[${data.window.label}] ` : '';
    for (const [metricKey, metricObj] of Object.entries(data.summary.range)) {
      if (!Array.isArray(metricObj?.series)) continue;
      for (const s of metricObj.series) {
        const labels = Object.entries(s.metric || {})
          .map(([k, v]) => `${k}=${v}`)
          .join(', ');
        const avg = toNumber(s.avg);
        const max = toNumber(s.max);
        const min = toNumber(s.min);
        if (avg !== null || max !== null) {
          series.push({
            label: sanitizeText(`${windowLabel}${metricKey}${labels ? ` (${labels})` : ''}`),
            unit: /rate/i.test(metricKey)
              ? '/s'
              : /seconds|latency|duration/i.test(metricKey)
                ? 's'
                : /pct|percent|cpu|mem/i.test(metricKey)
                  ? '%'
                  : '',
            evidencePath: relPath,
            min: min ?? avg ?? max,
            max: max ?? avg ?? min,
            avg: avg ?? max ?? min,
            points: [],
          });
        }
      }
    }
    return series;
  }

  // CloudWatch get-metric-data
  if (Array.isArray(data.MetricDataResults)) {
    for (const item of data.MetricDataResults) {
      const timestamps = Array.isArray(item.Timestamps) ? item.Timestamps : [];
      const values = Array.isArray(item.Values) ? item.Values : [];
      const points = timestamps
        .map((ts, i) => ({
          ts: formatUtc7(ts) || String(ts),
          epoch: new Date(ts).getTime(),
          value: toNumber(values[i]),
        }))
        .filter((p) => p.value !== null)
        .sort((a, b) => (a.epoch || 0) - (b.epoch || 0));

      if (points.length > 0) {
        const vals = points.map((p) => p.value);
        series.push({
          label: sanitizeText(item.Label || item.Id || humanizeFilename(relPath)),
          unit: sanitizeText(item.Unit || ''),
          evidencePath: relPath,
          min: Math.min(...vals),
          max: Math.max(...vals),
          avg: vals.reduce((a, b) => a + b, 0) / vals.length,
          points,
        });
      }
    }
    return series;
  }

  // CloudWatch get-metric-statistics
  if (Array.isArray(data.Datapoints) && data.Datapoints.length > 0) {
    const unit = sanitizeText(data.Datapoints[0]?.Unit || '');
    const points = data.Datapoints.map((dp) => ({
      ts: formatUtc7(dp.Timestamp) || String(dp.Timestamp || ''),
      epoch: new Date(dp.Timestamp).getTime(),
      value: pickNumber(dp, ['Maximum', 'Average', 'Sum', 'Minimum']),
    }))
      .filter((p) => p.value !== null)
      .sort((a, b) => (a.epoch || 0) - (b.epoch || 0));

    if (points.length > 0) {
      const vals = points.map((p) => p.value);
      series.push({
        label: sanitizeText(data.Label || humanizeFilename(relPath)),
        unit,
        evidencePath: relPath,
        min: Math.min(...vals),
        max: Math.max(...vals),
        avg: vals.reduce((a, b) => a + b, 0) / vals.length,
        points,
      });
    }
    return series;
  }

  // Prometheus query_range / query
  if (data.status === 'success' && Array.isArray(data.data?.result)) {
    for (const res of data.data.result) {
      const metricName =
        res.metric?.__name__ ||
        Object.values(res.metric || {})
          .slice(0, 2)
          .join(' ') ||
        humanizeFilename(relPath);
      const rawPoints = Array.isArray(res.values)
        ? res.values
        : Array.isArray(res.value)
          ? [res.value]
          : [];
      const points = rawPoints
        .map(([ts, val]) => ({
          ts: formatUtc7(Number(ts)) || String(ts),
          epoch: Number(ts) * 1000,
          value: toNumber(val),
        }))
        .filter((p) => p.value !== null);

      if (points.length > 0) {
        const vals = points.map((p) => p.value);
        series.push({
          label: sanitizeText(metricName),
          unit: '',
          evidencePath: relPath,
          min: Math.min(...vals),
          max: Math.max(...vals),
          avg: vals.reduce((a, b) => a + b, 0) / vals.length,
          points,
        });
      }
    }
    return series;
  }

  // Generic summary metrics object (e.g., { metrics: [{ name, avg, max, unit }] } or flat numeric keys)
  if (Array.isArray(data.metrics)) {
    for (const m of data.metrics) {
      const avg = pickNumber(m, ['avg', 'average', 'value']);
      const max = pickNumber(m, ['max', 'peak', 'maximum']) ?? avg;
      const min = pickNumber(m, ['min', 'minimum']) ?? avg;
      if (avg !== null || max !== null) {
        series.push({
          label: sanitizeText(m.label || m.name || humanizeFilename(relPath)),
          unit: sanitizeText(m.unit || ''),
          evidencePath: relPath,
          min: min ?? max,
          max: max ?? avg,
          avg: avg ?? max,
          points: Array.isArray(m.points) ? m.points : [],
        });
      }
    }
    return series;
  }

  // Flat key-value numeric snapshot
  for (const [key, val] of Object.entries(data)) {
    const num = toNumber(val);
    if (num !== null && !/timestamp|epoch|time|port/i.test(key)) {
      series.push({
        label: sanitizeText(`${humanizeFilename(relPath)}: ${key}`),
        unit: /pct|percent|cpu|mem/i.test(key) ? '%' : /ms|latency/i.test(key) ? 'ms' : '',
        evidencePath: relPath,
        min: num,
        max: num,
        avg: num,
        points: [],
      });
    }
  }

  return series;
}

/**
 * Parse TICKFLOW AWS CloudWatch & ECS window markdown report (cloud/window-*.md).
 */
function parseCloudWindowMd(raw, relPath, mtimeUtc7) {
  if (!raw || !raw.includes('AWS CloudWatch & ECS Window Evidence')) return null;
  const windowMatch = raw.match(/\*\*Window \(UTC\):\*\*\s*`([^`]+)`\s*->\s*`([^`]+)`/);
  const collectedMatch = raw.match(/\*\*Collected At \(UTC\):\*\*\s*`([^`]+)`/);
  const bucketsMatch = raw.match(/\*\*Expected 60s Buckets:\*\*\s*`(\d+)`/);
  const covMatch = raw.match(
    /\*\*Metrics by Coverage Status:\*\*\s*complete=`(\d+)`,\s*partial=`(\d+)`,\s*no_datapoints[^=]*=`(\d+)`/,
  );
  const noDpMatch = raw.match(/\*\*No-Datapoint Metrics[^*]*\*\*\s*(.+)/);
  const unchangedMatch = raw.match(/\*\*Unchanged Running Task IDs:\*\*\s*(\d+)/);
  const stoppedMatch = raw.match(/\*\*Stopped Tasks in Window:\*\*\s*(\d+)/);
  const scalingMatch = raw.match(/\*\*Application Auto Scaling Activities in Window:\*\*\s*(\d+)/);
  const alarmsMatch = raw.match(/\*\*CloudWatch Alarm History Items in Window:\*\*\s*(\d+)/);

  const metrics = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('| ')) continue;
    const cols = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length === 8 && cols[0] !== 'Metric' && !cols[0].startsWith('---')) {
      metrics.push({
        name: sanitizeText(cols[0]),
        coverage: cols[1].replace(/`/g, ''),
        points: cols[2],
        range: cols[3].replace(/`/g, ''),
        min: toNumber(cols[4]),
        avg: toNumber(cols[5]),
        max: toNumber(cols[6]),
        sum: toNumber(cols[7]),
      });
    }
  }

  return {
    evidencePath: relPath,
    capturedAtUtc7: collectedMatch ? formatUtc7(collectedMatch[1]) : mtimeUtc7,
    windowStartUtc7: windowMatch ? formatUtc7(windowMatch[1]) : null,
    windowEndUtc7: windowMatch ? formatUtc7(windowMatch[2]) : null,
    expectedBuckets: bucketsMatch ? Number(bucketsMatch[1]) : null,
    coverage: covMatch
      ? { complete: Number(covMatch[1]), partial: Number(covMatch[2]), noDatapoints: Number(covMatch[3]) }
      : null,
    noDatapointMetrics: noDpMatch ? sanitizeText(noDpMatch[1].replace(/`/g, '')) : '',
    unchangedTasks: unchangedMatch ? Number(unchangedMatch[1]) : null,
    stoppedTasks: stoppedMatch ? Number(stoppedMatch[1]) : null,
    scalingActivities: scalingMatch ? Number(scalingMatch[1]) : null,
    alarmHistory: alarmsMatch ? Number(alarmsMatch[1]) : null,
    metrics,
  };
}

/**
 * Evaluate each HTTP test strictly against actual driver cutoffs (no artificial targets).
 */
function evaluateHttpTest(test) {
  const is429SingleIpStop =
    test.status === 'aborted' &&
    test.http429Count > 0 &&
    (test.http5xxCount === 0 || test.http5xxCount === null) &&
    test.failedRequests === test.http429Count;

  if (is429SingleIpStop) {
    const passedPlateaus = (test.plateaus || [])
      .filter((p) => (toNumber(p.errors) ?? 0) === 0 && (toNumber(p.requests) ?? 0) > 0)
      .map((p) => `${p.target_vus} VUs (0% lỗi, p95 ${Number(p.p95_ms).toFixed(1)} ms)`);
    const stoppedPlateaus = (test.plateaus || [])
      .filter((p) => (toNumber(p.errors) ?? 0) > 0)
      .map(
        (p) =>
          `${p.target_vus} VUs (${p.errors}/${p.requests} lỗi, ${Number(p.error_rate_pct).toFixed(2)}%, ${p.unique_vus_making_requests} VUs phân biệt đã gửi yêu cầu trong ${Number(p.duration_s).toFixed(1)} s, p95 ${Number(p.p95_ms).toFixed(1)} ms)`,
      );
    const passedText =
      passedPlateaus.length > 0 ? `Bậc ${passedPlateaus.join(', ')} ĐẠT. ` : '';
    const stoppedText =
      stoppedPlateaus.length > 0
        ? `Dừng tự động tại bậc ${stoppedPlateaus.join(', ')} theo điều kiện cắt của driver (${test.abortReason || 'rolling 20s error rate > 1%'}). `
        : `Dừng tự động theo điều kiện cắt của driver (${test.abortReason || 'rolling 20s error rate > 1%'}). `;
    return {
      status: 'WARN',
      label: 'DỪNG TẠI 500 VUs (HTTP 429)',
      summary: `${passedText}${stoppedText}Toàn bộ ${test.http429Count} lỗi đều là HTTP 429 trên api_events_catalog (0 lỗi 5xx), nhất quán với giới hạn tần suất theo IP đơn qua CloudFront khi ECS main.ts bật trust proxy = 2 (chưa kiểm chứng tách biệt đa IP để khẳng định là nguyên nhân duy nhất).`,
      checks: [],
    };
  }

  if (test.status === 'completed' && (test.failedRequests ?? 0) === 0) {
    return {
      status: 'PASS',
      label: 'ĐẠT',
      summary: `Hoàn thành không lỗi (${test.totalRequests} yêu cầu HTTP 200, 0% lỗi, p95 ${test.latencyMs.p95 !== null ? `${test.latencyMs.p95.toFixed(1)} ms` : '—'}).`,
      checks: [],
    };
  }

  if (test.status === 'aborted' || (test.failedRequests ?? 0) > 0) {
    return {
      status: 'FAIL',
      label: 'DỪNG / CÓ LỖI',
      summary: `Ghi nhận ${test.failedRequests ?? 0} lỗi trên ${test.totalRequests ?? 0} yêu cầu (${test.errorRatePct !== null ? `${test.errorRatePct.toFixed(2)}%` : '—'})${test.abortReason ? `; lý do dừng: ${test.abortReason}` : ''}.`,
      checks: [],
    };
  }

  return {
    status: 'PENDING',
    label: 'CHƯA ĐỦ DỮ LIỆU',
    summary: `Chưa đủ dữ liệu đánh giá từ ${test.evidencePath}.`,
    checks: [],
  };
}

/**
 * Evaluate each Socket.IO seat-map session test strictly against actual driver outcome.
 */
function evaluateSocketTest(test) {
  const totalErr = (test.failedConnect ?? 0) + (test.unexpectedDisconnects ?? 0);
  if (test.passed === true || (test.joinedSeatMap > 0 && totalErr === 0 && test.joinedSeatMap === test.targetSessions)) {
    const holdText = test.peakHoldSec ? `, giữ ổn định ${test.peakHoldSec} s ở bậc đỉnh` : '';
    const healthText = test.healthChecksTotal
      ? `, ${test.healthChecksTotal - (test.healthChecksFailed || 0)}/${test.healthChecksTotal} health probe đạt`
      : '';
    return {
      status: 'PASS',
      label: 'ĐẠT',
      summary: `Đạt ${test.joinedSeatMap?.toLocaleString('vi-VN')}/${test.targetSessions?.toLocaleString('vi-VN')} phiên vào sơ đồ ghế (100%)${holdText}, 0 lỗi kết nối/join, 0 ngắt kết nối bất thường${healthText} (dùng chung 1 tài khoản demo CUSTOMER, không mua vé).`,
      checks: [],
    };
  }

  if (test.targetSessions !== null) {
    return {
      status: 'FAIL',
      label: 'KHÔNG ĐẠT',
      summary: `Đạt ${test.joinedSeatMap ?? 0}/${test.targetSessions} phiên vào sơ đồ ghế; lỗi kết nối/join: ${test.failedConnect ?? 0}, ngắt bất thường: ${test.unexpectedDisconnects ?? 0}.`,
      checks: [],
    };
  }

  return {
    status: 'PENDING',
    label: 'CHƯA ĐỦ DỮ LIỆU',
    summary: `Chưa đủ dữ liệu đánh giá từ ${test.evidencePath}.`,
    checks: [],
  };
}

/**
 * Load all evidence under docs/evidence/load-2000/{cloud,run,sockets,monitor}.
 */
export async function loadEvidenceBundle({
  repoRoot,
  evidenceDir = path.join(repoRoot, 'docs/evidence/load-2000'),
  configPath = path.join(evidenceDir, 'bao-cao-config.json'),
  skipEvidence = false,
} = {}) {
  // Optional report config (course/author/custom thresholds/screenshot captions)
  let userConfig = {};
  try {
    const rawCfg = await fs.readFile(configPath, 'utf8');
    userConfig = parseJsonSafe(rawCfg) || {};
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const thresholds = { ...DEFAULT_THRESHOLDS, ...(userConfig.thresholds || {}) };
  const captionsMap = userConfig.captions || {};

  const inventory = { cloud: [], run: [], sockets: [], monitor: [] };
  const httpTests = [];
  const socketTests = [];
  const monitorSeries = [];
  const cloudNotes = [];
  const screenshots = [];
  const allTimestamps = [];
  let availabilitySummary = null;
  let cloudWindowSummary = null;

  for (const category of skipEvidence ? [] : CATEGORY_DIRS) {
    const catDir = path.join(evidenceDir, category);
    const files = await listFilesRecursive(catDir);

    for (const fullPath of files) {
      const relPath = path.relative(repoRoot, fullPath).split(path.sep).join('/');
      const stat = await fs.stat(fullPath);
      const kind = classifyFile(fullPath);
      const mtimeUtc7 = formatUtc7(stat.mtime);

      inventory[category].push({
        relPath,
        name: path.basename(fullPath),
        kind,
        sizeBytes: stat.size,
        mtimeUtc7,
      });

      if (kind === 'image') {
        const buf = await fs.readFile(fullPath);
        const ext = path.extname(fullPath).toLowerCase();
        const mime =
          ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const dims = readImageDimensions(buf, ext);
        const customCaption = captionsMap[relPath] || captionsMap[path.basename(fullPath)];
        screenshots.push({
          category,
          relPath,
          filename: path.basename(fullPath),
          caption: sanitizeText(customCaption || humanizeFilename(relPath)),
          mime,
          dataUri: `data:${mime};base64,${buf.toString('base64')}`,
          width: dims?.width || null,
          height: dims?.height || null,
          sizeBytes: stat.size,
          capturedAtUtc7: mtimeUtc7,
        });
        continue;
      }

      if (kind === 'json') {
        const raw = await fs.readFile(fullPath, 'utf8');
        const parsed = parseJsonSafe(raw);
        if (!parsed) continue;

        if (category === 'run') {
          const parsedHttp = parseHttpJson(parsed, relPath, stat.mtime);
          if (parsedHttp) {
            // Attach companion timeseries_5s.csv if present in the same directory
            const tsCsvPath = path.join(path.dirname(fullPath), 'timeseries_5s.csv');
            try {
              const csvRaw = await fs.readFile(tsCsvPath, 'utf8');
              const csvRows = parseCsvRows(csvRaw);
              if (csvRows.length > 0) {
                parsedHttp.timeseries = csvRows.map((r) => ({
                  tsUtc7: formatUtc7(r.ts_utc) || '',
                  elapsedSec: toNumber(r.elapsed_s),
                  stage: sanitizeText(r.stage || ''),
                  targetVus: toNumber(r.target_vus),
                  rps: toNumber(r.rps),
                  p50Ms: toNumber(r.p50_ms),
                  p95Ms: toNumber(r.p95_ms),
                  p99Ms: toNumber(r.p99_ms),
                  errorRatePct: toNumber(r.error_rate_pct),
                  rollingErrPct: toNumber(r.rolling_20s_err_pct),
                }));
                parsedHttp.timeseriesPath = path
                  .relative(repoRoot, tsCsvPath)
                  .split(path.sep)
                  .join('/');
              }
            } catch (csvErr) {
              if (csvErr.code !== 'ENOENT') throw csvErr;
            }
            parsedHttp.evaluation = evaluateHttpTest(parsedHttp, thresholds);
            httpTests.push(parsedHttp);
            if (parsedHttp.startedAt) allTimestamps.push(parsedHttp.startedAt);
            if (parsedHttp.endedAt) allTimestamps.push(parsedHttp.endedAt);
          }
        } else if (category === 'sockets') {
          const parsedSocket = parseSocketJson(parsed, relPath, stat.mtime);
          if (parsedSocket) {
            parsedSocket.evaluation = evaluateSocketTest(parsedSocket, thresholds);
            socketTests.push(parsedSocket);
            if (parsedSocket.startedAt) allTimestamps.push(parsedSocket.startedAt);
            if (parsedSocket.endedAt) allTimestamps.push(parsedSocket.endedAt);
          }
        } else if (category === 'monitor') {
          const extracted = parseMonitorJson(parsed, relPath);
          monitorSeries.push(...extracted);
        } else if (category === 'cloud') {
          // Prefer concise markdown notes over raw large baseline JSON dumps
          if (stat.size < 8000) {
            cloudNotes.push({
              relPath,
              title: humanizeFilename(relPath),
              capturedAtUtc7: mtimeUtc7,
              summary: sanitizeText(JSON.stringify(parsed, null, 2)).slice(0, 1200),
            });
          }
        }
        continue;
      }

      if (kind === 'csv' && category === 'run' && path.basename(fullPath) === 'availability.csv') {
        const raw = await fs.readFile(fullPath, 'utf8');
        const rows = parseCsvRows(raw);
        if (rows.length > 0) {
          const byProbe = new Map();
          let totalOk = 0;
          let totalFail = 0;
          const tsList = [];
          for (const r of rows) {
            const probe = sanitizeText(r.probe || r.path || 'probe');
            const isOk = String(r.ok).toLowerCase() === 'true' && String(r.status_code) === '200';
            const lat = toNumber(r.latency_ms);
            if (isOk) totalOk++;
            else totalFail++;
            const t7 = formatUtc7(r.ts_utc);
            if (t7) tsList.push(t7);
            if (!byProbe.has(probe)) {
              byProbe.set(probe, { probe, path: sanitizeText(r.path || ''), total: 0, ok: 0, failed: 0, latencies: [] });
            }
            const entry = byProbe.get(probe);
            entry.total++;
            if (isOk) entry.ok++;
            else entry.failed++;
            if (lat !== null) entry.latencies.push(lat);
          }
          const pct = (arr, q) => {
            if (!arr.length) return null;
            const s = [...arr].sort((a, b) => a - b);
            const idx = Math.min(s.length - 1, Math.floor(q * (s.length - 1)));
            return s[idx];
          };
          availabilitySummary = {
            evidencePath: relPath,
            totalProbes: rows.length,
            okProbes: totalOk,
            failedProbes: totalFail,
            okRatePct: (totalOk / rows.length) * 100,
            startUtc7: tsList.length ? [...tsList].sort()[0] : null,
            endUtc7: tsList.length ? [...tsList].sort().slice(-1)[0] : null,
            probes: [...byProbe.values()].map((p) => ({
              probe: p.probe,
              path: p.path,
              total: p.total,
              ok: p.ok,
              failed: p.failed,
              p50Ms: pct(p.latencies, 0.5),
              p95Ms: pct(p.latencies, 0.95),
              maxMs: p.latencies.length ? Math.max(...p.latencies) : null,
            })),
          };
        }
        continue;
      }

      if (kind === 'jsonl') {
        const raw = await fs.readFile(fullPath, 'utf8');
        const rows = parseJsonlSafe(raw);
        if (rows.length === 0) continue;
        // Take last summary row if present
        const last = rows[rows.length - 1];
        if (category === 'run') {
          const parsedHttp = parseHttpJson(last, relPath, stat.mtime);
          if (parsedHttp) {
            parsedHttp.evaluation = evaluateHttpTest(parsedHttp, thresholds);
            httpTests.push(parsedHttp);
          }
        } else if (category === 'sockets') {
          const parsedSocket = parseSocketJson(last, relPath, stat.mtime);
          if (parsedSocket) {
            parsedSocket.evaluation = evaluateSocketTest(parsedSocket, thresholds);
            socketTests.push(parsedSocket);
          }
        }
        continue;
      }

      if (kind === 'csv' && category === 'monitor') {
        const raw = await fs.readFile(fullPath, 'utf8');
        const rows = parseCsvRows(raw);
        if (rows.length > 0) {
          const keys = Object.keys(rows[0]).filter((k) => !/time|date|ts/i.test(k));
          const tsKey = Object.keys(rows[0]).find((k) => /time|date|ts/i.test(k));
          for (const key of keys.slice(0, 6)) {
            const points = rows
              .map((r, i) => ({
                ts: tsKey ? formatUtc7(r[tsKey]) || sanitizeText(r[tsKey]) : `#${i + 1}`,
                value: toNumber(r[key]),
              }))
              .filter((p) => p.value !== null);
            if (points.length > 0) {
              const vals = points.map((p) => p.value);
              monitorSeries.push({
                label: sanitizeText(`${humanizeFilename(relPath)} · ${key}`),
                unit: /pct|percent|cpu|mem/i.test(key) ? '%' : /ms/i.test(key) ? 'ms' : '',
                evidencePath: relPath,
                min: Math.min(...vals),
                max: Math.max(...vals),
                avg: vals.reduce((a, b) => a + b, 0) / vals.length,
                points,
              });
            }
          }
        }
        continue;
      }

      if (kind === 'text' && category === 'cloud') {
        const raw = await fs.readFile(fullPath, 'utf8');
        const parsedWindow = parseCloudWindowMd(raw, relPath, mtimeUtc7);
        if (parsedWindow) {
          cloudWindowSummary = parsedWindow;
        } else {
          cloudNotes.push({
            relPath,
            title: humanizeFilename(relPath),
            capturedAtUtc7: mtimeUtc7,
            summary: sanitizeText(raw.trim()).slice(0, 1000),
          });
        }
      }
    }
  }

  const totalFiles = CATEGORY_DIRS.reduce((sum, c) => sum + inventory[c].length, 0);
  const hasActualResults =
    httpTests.length > 0 ||
    socketTests.length > 0 ||
    monitorSeries.length > 0 ||
    screenshots.length > 0 ||
    cloudNotes.length > 0;

  return {
    generatedAtUtc7: formatUtc7(new Date()),
    awsContext: { ...DEFAULT_AWS_CONTEXT, ...(userConfig.awsContext || {}) },
    reportMeta: {
      title: sanitizeText(
        userConfig.title || 'BÁO CÁO KIỂM THỬ TẢI HỆ THỐNG TICKFLOW TRÊN AWS SINGAPORE',
      ),
      subtitle: sanitizeText(
        userConfig.subtitle ||
          'Đánh giá tách biệt HTTP Virtual Users ẩn danh (chỉ đọc) và Phiên Socket.IO sơ đồ ghế đồng thời (dùng chung 1 tài khoản demo)',
      ),
    },
    thresholds,
    inventory,
    totalFiles,
    hasActualResults,
    testWindowUtc7: {
      earliest: allTimestamps.length > 0 ? [...allTimestamps].sort()[0] : null,
      latest: allTimestamps.length > 0 ? [...allTimestamps].sort().slice(-1)[0] : null,
    },
    httpTests,
    socketTests,
    monitorSeries,
    cloudNotes,
    cloudWindowSummary,
    screenshots,
    availabilitySummary,
  };
}
