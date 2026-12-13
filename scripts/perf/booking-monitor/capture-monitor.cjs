#!/usr/bin/env node
'use strict';

/**
 * Playwright screenshot + Prometheus query capture for isolated booking-2000 workloads
 * (queue, room, race, funnel). Localhost-only, no AWS, no secrets/PII.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

const SCRATCH_DIR = '/dev/shm/tick-preview';
const DEFAULT_OUT_DIR = path.resolve(process.cwd(), 'docs/evidence/booking-2000/monitor');
const DEFAULT_GRAFANA_URL = 'http://127.0.0.1:13300';
const DEFAULT_PROM_URL = 'http://127.0.0.1:19090';

const WORKLOAD_QUERIES = {
  queue: {
    counts: '{__name__=~"queue_.*", __name__!~".*(_ms|_latency.*|_timestamp_ms)"}',
    latency: '{__name__=~"queue_.*(_ms|_latency.*)", __name__!~".*_timestamp_ms"}',
  },
  room: {
    counts: '{__name__=~"room_.*", __name__!~".*(_ms|_latency.*|_timestamp_ms)"}',
    latency: '{__name__=~"room_.*(_ms|_latency.*)", __name__!~".*_timestamp_ms"}',
  },
  socket: {
    counts: '{__name__=~"room_.*", __name__!~".*(_ms|_latency.*|_timestamp_ms)"}',
    latency: '{__name__=~"room_.*(_ms|_latency.*)", __name__!~".*_timestamp_ms"}',
  },
  race: {
    counts: '{__name__=~"race_.*", __name__!~".*(_ms|_latency.*|_timestamp_ms)"}',
    latency: '{__name__=~"race_.*(_ms|_latency.*)", __name__!~".*_timestamp_ms"}',
  },
  funnel: {
    counts: '{__name__=~"(funnel_purchases_completed|funnel_orders_ok|funnel_payments_ok|funnel_reconciled_tickets)"}',
    latency: '{__name__=~"(funnel_inflight_requests|funnel_peak_active_leases|funnel_errors_total|funnel_oversell_count)"}',
  },
  all: {
    counts:
      '{__name__=~"(queue|room|race|funnel|booking_test)_.*", __name__!~".*(_ms|_latency.*|_timestamp_ms|ingest_events_total|last_ingest_timestamp_seconds|exporter_.*)"}',
    latency: '{__name__=~"(queue|room|race|funnel|booking_test)_.*(_ms|_latency.*)", __name__!~".*_timestamp_ms"}',
  },
};

function parseArgs(argv) {
  const opts = {
    label: 'overview',
    dashboard: 'booking-2000',
    workload: 'all',
    from: null,
    to: null,
    step: '2s',
    outDir: DEFAULT_OUT_DIR,
    grafanaUrl: DEFAULT_GRAFANA_URL,
    promUrl: DEFAULT_PROM_URL,
  };

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--label' && next) { opts.label = next; i++; }
    else if (arg === '--dashboard' && next) { opts.dashboard = next; i++; }
    else if (arg === '--workload' && next) { opts.workload = next.toLowerCase(); i++; }
    else if (arg === '--from' && next) { opts.from = next; i++; }
    else if (arg === '--to' && next) { opts.to = next; i++; }
    else if (arg === '--step' && next) { opts.step = next; i++; }
    else if (arg === '--out-dir' && next) { opts.outDir = path.resolve(next); i++; }
    else if (arg === '--grafana-url' && next) { opts.grafanaUrl = next.replace(/\/$/, ''); i++; }
    else if (arg === '--prom-url' && next) { opts.promUrl = next.replace(/\/$/, ''); i++; }
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node capture-monitor.cjs [--label queue] [--workload queue|room|socket|race|funnel|all] [--dashboard booking-2000] [--from ISO_UTC] [--to ISO_UTC] [--step 2s] [--out-dir DIR]'
      );
      process.exit(0);
    }
  }

  if (!WORKLOAD_QUERIES[opts.workload]) {
    throw new Error(`Invalid --workload "${opts.workload}". Use queue, room, socket, race, funnel, or all.`);
  }

  const toMs = opts.to ? Date.parse(opts.to) : Math.floor(Date.now() / 1000) * 1000;
  if (Number.isNaN(toMs)) throw new Error(`Invalid --to UTC timestamp: ${opts.to}`);
  const fromMs = opts.from ? Date.parse(opts.from) : toMs - 5 * 60 * 1000;
  if (Number.isNaN(fromMs)) throw new Error(`Invalid --from UTC timestamp: ${opts.from}`);
  if (fromMs >= toMs) throw new Error('--from must be earlier than --to');

  opts.fromMs = fromMs;
  opts.toMs = toMs;
  opts.fromIso = new Date(fromMs).toISOString();
  opts.toIso = new Date(toMs).toISOString();
  opts.windowSec = Math.max(10, Math.round((toMs - fromMs) / 1000));
  return opts;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

function summarizeMatrix(result) {
  return (result || []).map((series) => {
    const vals = (series.values || [])
      .map(([, v]) => Number(v))
      .filter((n) => Number.isFinite(n));
    const min = vals.length ? Math.min(...vals) : null;
    const max = vals.length ? Math.max(...vals) : null;
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const last = vals.length ? vals[vals.length - 1] : null;
    return {
      metric: series.metric || {},
      samples: vals.length,
      min: min !== null ? Number(min.toFixed(6)) : null,
      avg: avg !== null ? Number(avg.toFixed(6)) : null,
      max: max !== null ? Number(max.toFixed(6)) : null,
      last: last !== null ? Number(last.toFixed(6)) : null,
    };
  });
}

function summarizeVector(result) {
  return (result || []).map((item) => ({
    metric: item.metric || {},
    value: item.value ? Number(Number(item.value[1]).toFixed(6)) : null,
  }));
}

async function exportPrometheusData(opts) {
  const startSec = Math.floor(opts.fromMs / 1000);
  const endSec = Math.floor(opts.toMs / 1000);
  const wlq = WORKLOAD_QUERIES[opts.workload];

  const rangeQueries = {
    exporter_up: 'up{job="booking-test-exporter"}',
    ingest_events_total: 'booking_test_ingest_events_total',
    workload_counts: wlq.counts,
    workload_latency_ms: wlq.latency,
    all_booking_test_metrics:
      '{__name__=~"(queue|room|race|funnel|booking_test)_.*", __name__!~"booking_test_(exporter_.*|ingest_events_total|last_ingest_timestamp_seconds)"}',
  };

  const instantQueries = {
    exporter_up_at_end: 'up{job="booking-test-exporter"}',
    ingest_events_at_end: 'booking_test_ingest_events_total',
    workload_counts_at_end: wlq.counts,
    workload_latency_at_end: wlq.latency,
  };

  const targetsResp = await fetchJson(`${opts.promUrl}/api/v1/targets`);
  const activeTargets = (targetsResp?.data?.activeTargets || []).map((t) => ({
    job: t.labels?.job || null,
    service: t.labels?.service || null,
    health: t.health || null,
    scrapeInterval: t.scrapeInterval || null,
    lastScrape: t.lastScrape || null,
    lastError: t.lastError || '',
  }));

  const rangeResults = {};
  const rangeSummary = {};
  for (const [key, expr] of Object.entries(rangeQueries)) {
    const u = new URL(`${opts.promUrl}/api/v1/query_range`);
    u.searchParams.set('query', expr);
    u.searchParams.set('start', String(startSec));
    u.searchParams.set('end', String(endSec));
    u.searchParams.set('step', opts.step);
    const data = await fetchJson(u.toString());
    rangeResults[key] = {
      expr,
      status: data.status,
      resultType: data.data?.resultType || null,
      result: data.data?.result || [],
    };
    rangeSummary[key] = {
      expr,
      series: summarizeMatrix(data.data?.result || []),
    };
  }

  const instantResults = {};
  const instantSummary = {};
  for (const [key, expr] of Object.entries(instantQueries)) {
    const u = new URL(`${opts.promUrl}/api/v1/query`);
    u.searchParams.set('query', expr);
    u.searchParams.set('time', String(endSec));
    const data = await fetchJson(u.toString());
    instantResults[key] = {
      expr,
      status: data.status,
      resultType: data.data?.resultType || null,
      result: data.data?.result || [],
    };
    instantSummary[key] = {
      expr,
      series: summarizeVector(data.data?.result || []),
    };
  }

  return {
    window: {
      label: opts.label,
      workload: opts.workload,
      fromUtc: opts.fromIso,
      toUtc: opts.toIso,
      fromUnix: startSec,
      toUnix: endSec,
      windowSeconds: opts.windowSec,
      step: opts.step,
    },
    activeTargets,
    rangeResults,
    instantResults,
    summary: {
      range: rangeSummary,
      instant: instantSummary,
    },
  };
}

function formatPromEndUtc(ms) {
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function formatPromRange(windowSec) {
  if (windowSec % 60 === 0) return `${windowSec / 60}m`;
  return `${windowSec}s`;
}

function buildPromGraphUrl(promUrl, panels, opts) {
  const u = new URL(`${promUrl}/query`);
  const rangeStr = formatPromRange(opts.windowSec);
  const endStr = formatPromEndUtc(opts.toMs);
  panels.forEach((expr, idx) => {
    u.searchParams.set(`g${idx}.expr`, expr);
    u.searchParams.set(`g${idx}.show_tree`, '0');
    u.searchParams.set(`g${idx}.tab`, 'graph');
    u.searchParams.set(`g${idx}.range_input`, rangeStr);
    u.searchParams.set(`g${idx}.end_input`, endStr);
    u.searchParams.set(`g${idx}.res_type`, 'auto');
    u.searchParams.set(`g${idx}.res_density`, 'medium');
    u.searchParams.set(`g${idx}.display_mode`, 'lines');
    u.searchParams.set(`g${idx}.show_exemplars`, '0');
  });
  return u.toString();
}

async function captureScreenshots(opts) {
  const ldFile = path.join(SCRATCH_DIR, 'ld');
  const ldPath = fs.existsSync(ldFile) ? fs.readFileSync(ldFile, 'utf8').trim() : (process.env.LD_LIBRARY_PATH || '');
  const tmpDir = path.join(SCRATCH_DIR, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });

  const browser = await chromium.launch({
    env: {
      ...process.env,
      TMPDIR: tmpDir,
      LD_LIBRARY_PATH: ldPath,
    },
    args: ['--disable-gpu', '--disable-dev-shm-usage'],
  });

  const savedFiles = [];
  const wlq = WORKLOAD_QUERIES[opts.workload];
  try {
    const context = await browser.newContext({
      viewport: { width: 1600, height: opts.dashboard !== 'booking-2000' ? 760 : 1200 },
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    });

    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    // 1. Grafana Booking-2000 Dashboard
    const grafanaDashUrl =
      `${opts.grafanaUrl}/d/${opts.dashboard}?orgId=1&from=${opts.fromMs}&to=${opts.toMs}&timezone=utc&kiosk`;
    await page.goto(grafanaDashUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('text=Exporter Scrape Target', { timeout: 25000 });
    if (opts.dashboard === 'booking-2000') await page.waitForSelector('text=Queue Workload', { timeout: 25000 });
    await page.waitForTimeout(3500);

    const grafanaOut = path.join(opts.outDir, `${opts.label}-grafana-booking-2000.png`);
    await page.screenshot({ path: grafanaOut, fullPage: true });
    savedFiles.push(grafanaOut);

    // 2. Prometheus Graph - Workload Counts & Latency
    const promWorkloadUrl = buildPromGraphUrl(
      opts.promUrl,
      [wlq.counts, wlq.latency],
      opts
    );
    await page.goto(promWorkloadUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    const promWorkloadOut = path.join(opts.outDir, `${opts.label}-prometheus-${opts.workload}.png`);
    await page.screenshot({ path: promWorkloadOut, fullPage: true });
    savedFiles.push(promWorkloadOut);

    // 3. Prometheus Graph - Exporter Health & Ingest Events
    const promHealthUrl = buildPromGraphUrl(
      opts.promUrl,
      ['up{job="booking-test-exporter"}', 'booking_test_ingest_events_total'],
      opts
    );
    await page.goto(promHealthUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    const promHealthOut = path.join(opts.outDir, `${opts.label}-prometheus-targets-ingest.png`);
    await page.screenshot({ path: promHealthOut, fullPage: true });
    savedFiles.push(promHealthOut);

    await context.close();
  } finally {
    await browser.close();
  }
  return savedFiles;
}

async function main() {
  const opts = parseArgs(process.argv);
  fs.mkdirSync(opts.outDir, { recursive: true });

  const grafanaHealth = await fetchJson(`${opts.grafanaUrl}/api/health`);
  const promReadyRes = await fetch(`${opts.promUrl}/-/ready`);
  if (!promReadyRes.ok) throw new Error(`Prometheus not ready: HTTP ${promReadyRes.status}`);

  const promExport = await exportPrometheusData(opts);
  const rangePath = path.join(opts.outDir, `${opts.label}-prometheus-range.json`);
  const summaryPath = path.join(opts.outDir, `${opts.label}-summary.json`);

  fs.writeFileSync(rangePath, JSON.stringify({
    capturedAtUtc: new Date().toISOString(),
    grafanaHealth: { database: grafanaHealth.database, version: grafanaHealth.version },
    window: promExport.window,
    activeTargets: promExport.activeTargets,
    rangeResults: promExport.rangeResults,
    instantResults: promExport.instantResults,
  }, null, 2));

  const screenshotPaths = await captureScreenshots(opts);

  const summaryDoc = {
    capturedAtUtc: new Date().toISOString(),
    grafanaHealth: { database: grafanaHealth.database, version: grafanaHealth.version },
    window: promExport.window,
    activeTargets: promExport.activeTargets,
    summary: promExport.summary,
    artifacts: [
      path.basename(rangePath),
      path.basename(summaryPath),
      ...screenshotPaths.map((p) => path.basename(p)),
    ],
  };
  fs.writeFileSync(summaryPath, JSON.stringify(summaryDoc, null, 2));

  console.log(JSON.stringify({
    ok: true,
    label: opts.label,
    workload: opts.workload,
    window: promExport.window,
    targetsUp: promExport.activeTargets.filter((t) => t.health === 'up').length,
    targetsTotal: promExport.activeTargets.length,
    files: summaryDoc.artifacts,
  }, null, 2));
}

main().catch((err) => {
  console.error('CAPTURE_ERROR:', err && err.message ? err.message : String(err));
  process.exit(1);
});
