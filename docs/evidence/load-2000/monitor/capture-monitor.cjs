#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('@playwright/test');

const SCRATCH_DIR = '/dev/shm/tick-preview';
const DEFAULT_OUT_DIR = path.resolve(process.cwd(), 'docs/evidence/load-2000/monitor');
const DEFAULT_GRAFANA_URL = 'http://127.0.0.1:3300';
const DEFAULT_PROM_URL = 'http://127.0.0.1:9090';
const DEFAULT_INSTANCE_ID = 'i-011506c570c127eb6';
const DEFAULT_AWS_PROFILE = 'tixflow';
const DEFAULT_AWS_REGION = 'ap-southeast-1';

function parseArgs(argv) {
  const opts = {
    label: 'baseline',
    from: null,
    to: null,
    step: '15s',
    outDir: DEFAULT_OUT_DIR,
    grafanaUrl: DEFAULT_GRAFANA_URL,
    promUrl: DEFAULT_PROM_URL,
    instanceId: DEFAULT_INSTANCE_ID,
    awsProfile: DEFAULT_AWS_PROFILE,
    awsRegion: DEFAULT_AWS_REGION,
    pairOnly: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--label' && next) { opts.label = next; i++; }
    else if (arg === '--from' && next) { opts.from = next; i++; }
    else if (arg === '--to' && next) { opts.to = next; i++; }
    else if (arg === '--step' && next) { opts.step = next; i++; }
    else if (arg === '--out-dir' && next) { opts.outDir = path.resolve(next); i++; }
    else if (arg === '--grafana-url' && next) { opts.grafanaUrl = next.replace(/\/$/, ''); i++; }
    else if (arg === '--prom-url' && next) { opts.promUrl = next.replace(/\/$/, ''); i++; }
    else if (arg === '--instance-id' && next) { opts.instanceId = next; i++; }
    else if (arg === '--aws-profile' && next) { opts.awsProfile = next; i++; }
    else if (arg === '--aws-region' && next) { opts.awsRegion = next; i++; }
    else if (arg === '--pair-only') { opts.pairOnly = true; }
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node capture-monitor.cjs [--label baseline] [--from ISO_UTC] [--to ISO_UTC] [--step 15s] [--out-dir DIR]'
      );
      process.exit(0);
    }
  }
  const toMs = opts.to ? Date.parse(opts.to) : Math.floor(Date.now() / 1000) * 1000;
  if (Number.isNaN(toMs)) throw new Error(`Invalid --to UTC timestamp: ${opts.to}`);
  const fromMs = opts.from ? Date.parse(opts.from) : toMs - 15 * 60 * 1000;
  if (Number.isNaN(fromMs)) throw new Error(`Invalid --from UTC timestamp: ${opts.from}`);
  if (fromMs >= toMs) throw new Error('--from must be earlier than --to');

  opts.fromMs = fromMs;
  opts.toMs = toMs;
  opts.fromIso = new Date(fromMs).toISOString();
  opts.toIso = new Date(toMs).toISOString();
  opts.windowSec = Math.max(15, Math.round((toMs - fromMs) / 1000));
  return opts;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

function awsExec(args, opts) {
  return execFileSync('aws', args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      AWS_PROFILE: opts.awsProfile,
      AWS_REGION: opts.awsRegion,
      AWS_PAGER: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

async function retrieveGrafanaPasswordViaSsm(opts) {
  const sendOut = awsExec([
    'ssm', 'send-command',
    '--instance-ids', opts.instanceId,
    '--document-name', 'AWS-RunShellScript',
    '--parameters', JSON.stringify({
      commands: ["awk -F= '/^GF_SECURITY_ADMIN_PASSWORD=/{print $2}' /root/grafana.env"],
    }),
    '--query', 'Command.CommandId',
    '--output', 'text',
  ], opts);

  if (!sendOut) throw new Error('SSM send-command did not return a CommandId');

  for (let attempt = 0; attempt < 25; attempt++) {
    await sleep(1000);
    let raw;
    try {
      raw = awsExec([
        'ssm', 'get-command-invocation',
        '--command-id', sendOut,
        '--instance-id', opts.instanceId,
        '--output', 'json',
      ], opts);
    } catch {
      continue;
    }
    const inv = JSON.parse(raw);
    if (inv.Status === 'Success') {
      const pw = (inv.StandardOutputContent || '').trim();
      if (!pw) throw new Error('SSM command succeeded but returned empty Grafana password');
      return pw;
    }
    if (['Failed', 'Cancelled', 'TimedOut', 'Undeliverable', 'Terminated'].includes(inv.Status)) {
      throw new Error(`SSM credential retrieval failed with status: ${inv.Status}`);
    }
  }
  throw new Error('Timed out waiting for SSM credential retrieval');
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

  const rangeQueries = {
    healthy_targets: 'sum by(service)(up{job="tixflow"})',
    http_requests_rate_by_status: 'sum by(status)(rate(tixflow_http_requests_total[2m]))',
    http_requests_rate_total: 'sum(rate(tixflow_http_requests_total[2m]))',
    seat_holds_rate_by_result: 'sum by(result)(rate(tixflow_holds_total[2m]))',
    socketio_connections: 'sum(tixflow_sockets)',
    scrape_duration_seconds_max: 'max by(service)(scrape_duration_seconds{job="tixflow"})',
  };

  const instantQueries = {
    http_requests_increase_window: `sum by(status)(increase(tixflow_http_requests_total[${opts.windowSec}s]))`,
    seat_holds_increase_window: `sum by(result)(increase(tixflow_holds_total[${opts.windowSec}s]))`,
    healthy_targets_at_end: 'sum by(service)(up{job="tixflow"})',
    socketio_connections_at_end: 'sum(tixflow_sockets)',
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
  // Format: YYYY-MM-DD HH:MM:SS (UTC)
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

async function captureScreenshots(opts, grafanaPassword) {
  const ldPath = fs.readFileSync(path.join(SCRATCH_DIR, 'ld'), 'utf8').trim();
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
  try {
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1050 },
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    });

    // Authenticate to Grafana via API inside browser context (no password in UI/screenshots/URLs)
    const loginResp = await context.request.post(`${opts.grafanaUrl}/login`, {
      data: { user: 'admin', password: grafanaPassword },
    });
    if (!loginResp.ok()) {
      throw new Error(`Grafana login failed with HTTP ${loginResp.status()}`);
    }

    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    // 1. Grafana TixFlow Dashboard
    const grafanaDashUrl =
      `${opts.grafanaUrl}/d/tixflow?orgId=1&from=${opts.fromMs}&to=${opts.toMs}&timezone=utc`;
    await page.goto(grafanaDashUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('text=Healthy targets', { timeout: 25000 });
    await page.waitForSelector('text=Socket.IO connections', { timeout: 25000 });
    await page.waitForSelector('canvas', { timeout: 25000 });
    await page.waitForTimeout(3500);

    const grafanaOut = path.join(opts.outDir, `${opts.label}-grafana-tixflow.png`);
    await page.screenshot({ path: grafanaOut, fullPage: false });
    savedFiles.push(grafanaOut);

    // 2. Prometheus Graph - HTTP requests/s & Seat holds/s (skipped when --pair-only)
    if (!opts.pairOnly) {
      const promHttpHoldsUrl = buildPromGraphUrl(
        opts.promUrl,
        [
          'sum by(status)(rate(tixflow_http_requests_total[2m]))',
          'sum by(result)(rate(tixflow_holds_total[2m]))',
        ],
        opts
      );
      await page.goto(promHttpHoldsUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('canvas', { timeout: 25000 });
      await page.waitForTimeout(3000);
      const promHttpHoldsOut = path.join(opts.outDir, `${opts.label}-prometheus-http-holds.png`);
      await page.screenshot({ path: promHttpHoldsOut, fullPage: true });
      savedFiles.push(promHttpHoldsOut);
    }

    // 3. Prometheus Graph - Healthy targets & Socket.IO connections
    const promTargetsSocketsUrl = buildPromGraphUrl(
      opts.promUrl,
      [
        'sum by(service)(up{job="tixflow"})',
        'sum(tixflow_sockets)',
      ],
      opts
    );
    await page.goto(promTargetsSocketsUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('canvas', { timeout: 25000 });
    await page.waitForTimeout(3000);
    const promTargetsSocketsOut = path.join(opts.outDir, `${opts.label}-prometheus-targets-sockets.png`);
    await page.screenshot({ path: promTargetsSocketsOut, fullPage: true });
    savedFiles.push(promTargetsSocketsOut);

    await context.close();
  } finally {
    await browser.close();
  }
  return savedFiles;
}

async function main() {
  const opts = parseArgs(process.argv);
  fs.mkdirSync(opts.outDir, { recursive: true });

  // Verify Grafana and Prometheus health
  const grafanaHealth = await fetchJson(`${opts.grafanaUrl}/api/health`);
  const promReadyRes = await fetch(`${opts.promUrl}/-/ready`);
  if (!promReadyRes.ok) throw new Error(`Prometheus not ready: HTTP ${promReadyRes.status}`);

  // Export Prometheus range & instant data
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

  // Retrieve Grafana password securely in-memory via SSM and capture screenshots
  let grafanaPassword = await retrieveGrafanaPasswordViaSsm(opts);
  let screenshotPaths;
  try {
    screenshotPaths = await captureScreenshots(opts, grafanaPassword);
  } finally {
    grafanaPassword = '';
  }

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
