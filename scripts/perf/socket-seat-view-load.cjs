#!/usr/bin/env node
'use strict';

/**
 * Bounded WebSocket seat-view concurrency driver (read-only event:join).
 *
 * Scope & safety:
 * - Target origin strictly locked to https://d1umvs3letd44x.cloudfront.net
 * - Target event strictly locked to public slug "demo-anh-trai-say-hi"
 * - Uses real socket.io-client (transports: ['websocket'], forceNew: true, reconnection: false)
 * - Authenticates ONCE via normal POST /api/v1/auth/login with the authorized seeded demo CUSTOMER
 *   account (same demo principal shared across all connections, stated explicitly in output/artifacts)
 * - Emits ONLY event:join and verifies normal ack { ok: true }; no holds, no writes, no bypasses
 * - Stops immediately on auth failures (no retries); aborts on >1% failures, sustained slowdown,
 *   or health failures
 * - Never prints or saves passwords, tokens, cookies, or user identifiers/PII
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { io } = require('socket.io-client');

const ALLOWED_ORIGIN = 'https://d1umvs3letd44x.cloudfront.net';
const ALLOWED_EVENT_SLUG = 'demo-anh-trai-say-hi';
const MAX_RAMP_RATE_PER_SEC = 15;
const DEFAULT_RAMP_RATE_PER_SEC = 14;
const SAMPLE_INTERVAL_MS = 5000;
const HEALTH_TIMEOUT_MS = 5000;
const CONNECT_TIMEOUT_MS = 10000;
const JOIN_TIMEOUT_MS = 10000;
const FAILURE_ABORT_PCT = 1.0;
const SLOW_HEALTH_MS = 2000;
const SLOW_SOCKET_P95_MS = 5000;
const SLOW_CONSECUTIVE_LIMIT = 3;
const HEALTH_CONSECUTIVE_FAIL_LIMIT = 2;

const STAGES = [
  { name: 'S1_100', target: 100, holdSec: 45 },
  { name: 'S2_500', target: 500, holdSec: 45 },
  { name: 'S3_1000', target: 1000, holdSec: 45 },
  { name: 'S4_1500', target: 1500, holdSec: 45 },
  { name: 'S5_2000', target: 2000, holdSec: 150 },
];

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(REPO_ROOT, 'docs', 'evidence', 'load-2000', 'sockets');

function parseArgs(argv) {
  const args = {
    mode: 'readiness',
    confirmGo: false,
    rate: DEFAULT_RAMP_RATE_PER_SEC,
    awsProfile: process.env.AWS_PROFILE || 'tixflow',
    awsRegion: process.env.AWS_REGION || 'ap-southeast-1',
    ssmParam: process.env.DEMO_PASSWORD_SSM_PARAM || '/tixflow72/DEMO_PASSWORD',
    outDir: EVIDENCE_DIR,
    skipTfCheck: false,
  };

  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--mode' && argv[i + 1]) {
      args.mode = argv[++i];
    } else if (token === '--confirm-go') {
      args.confirmGo = true;
    } else if (token === '--rate' && argv[i + 1]) {
      args.rate = Number(argv[++i]);
    } else if (token === '--aws-profile' && argv[i + 1]) {
      args.awsProfile = argv[++i];
    } else if (token === '--aws-region' && argv[i + 1]) {
      args.awsRegion = argv[++i];
    } else if (token === '--out-dir' && argv[i + 1]) {
      args.outDir = path.resolve(argv[++i]);
    } else if (token === '--skip-tf-check') {
      args.skipTfCheck = true;
    } else if (token === '--help' || token === '-h') {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unsupported argument: ${token}`);
    }
  }

  if (!['readiness', 'load'].includes(args.mode)) {
    throw new Error(`Invalid --mode "${args.mode}". Use "readiness" or "load".`);
  }
  if (!Number.isFinite(args.rate) || args.rate <= 0 || args.rate > MAX_RAMP_RATE_PER_SEC) {
    throw new Error(`Invalid --rate "${args.rate}". Must be > 0 and <= ${MAX_RAMP_RATE_PER_SEC}.`);
  }
  if (args.mode === 'load' && !args.confirmGo) {
    throw new Error('Refusing to run --mode load without explicit --confirm-go.');
  }
  return args;
}

function printUsage() {
  console.log(
    [
      'Usage:',
      '  node scripts/perf/socket-seat-view-load.cjs --mode readiness',
      '  node scripts/perf/socket-seat-view-load.cjs --mode load --confirm-go [--rate 14]',
      '',
      'Options:',
      '  --mode readiness|load    readiness runs 1-socket check; load runs 100/500/1000/1500/2000 stages',
      '  --confirm-go             required safety gate to execute --mode load',
      '  --rate <N>               new sockets/sec during ramp (default 14, max 15)',
      '  --aws-profile <name>     AWS CLI profile for SSM secret lookup (default: tixflow)',
      '  --aws-region <region>    AWS region (default: ap-southeast-1)',
      '  --out-dir <path>         sanitized evidence directory (default: docs/evidence/load-2000/sockets)',
      '  --skip-tf-check          skip local terraform output site verification',
    ].join('\n'),
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function utcNow() {
  return new Date().toISOString();
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function countOpenFds() {
  try {
    return fs.readdirSync('/proc/self/fd').length;
  } catch {
    return -1;
  }
}

function readFdLimits() {
  try {
    const content = fs.readFileSync('/proc/self/limits', 'utf8');
    const line = content.split('\n').find((l) => l.startsWith('Max open files'));
    if (!line) return { soft: null, hard: null };
    const parts = line.replace('Max open files', '').trim().split(/\s+/);
    return {
      soft: parts[0] === 'unlimited' ? Infinity : Number(parts[0]),
      hard: parts[1] === 'unlimited' ? Infinity : Number(parts[1]),
    };
  } catch {
    return { soft: null, hard: null };
  }
}

function getMemoryMb() {
  const m = process.memoryUsage();
  return {
    rssMb: Number((m.rss / (1024 * 1024)).toFixed(1)),
    heapUsedMb: Number((m.heapUsed / (1024 * 1024)).toFixed(1)),
  };
}

function verifyTerraformSite(skipTfCheck) {
  if (skipTfCheck) return { checked: false, matchesAllowed: true };
  const tfDir = path.join(REPO_ROOT, 'infrastructure', 'aws');
  const site = execFileSync('terraform', ['-chdir=' + tfDir, 'output', '-raw', 'site'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  if (site !== ALLOWED_ORIGIN) {
    throw new Error(`Terraform site output mismatch: expected ${ALLOWED_ORIGIN}, got ${site}`);
  }
  return { checked: true, matchesAllowed: true };
}

function loadDemoSecretInternally(awsProfile, awsRegion, ssmParam) {
  if (process.env.DEMO_PASSWORD && process.env.DEMO_PASSWORD.length >= 12) {
    return { password: process.env.DEMO_PASSWORD, source: 'env' };
  }
  const value = execFileSync(
    'aws',
    [
      '--profile',
      awsProfile,
      '--region',
      awsRegion,
      'ssm',
      'get-parameter',
      '--name',
      ssmParam,
      '--with-decryption',
      '--query',
      'Parameter.Value',
      '--output',
      'text',
    ],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  ).trim();
  if (!value || value.length < 12) {
    throw new Error('Demo password secret unavailable or invalid length.');
  }
  return { password: value, source: 'aws-ssm' };
}

function makeSanitizer(secrets) {
  const needles = secrets.filter((s) => typeof s === 'string' && s.length >= 4);
  return function sanitize(input) {
    let text = String(input ?? '');
    for (const needle of needles) {
      if (text.includes(needle)) text = text.split(needle).join('[REDACTED]');
    }
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
    text = text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]');
    return text;
  };
}

async function fetchJsonWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const latencyMs = Number((performance.now() - start).toFixed(2));
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { ok: res.ok, status: res.status, latencyMs, body };
  } finally {
    clearTimeout(timer);
  }
}

async function checkHealth() {
  try {
    const res = await fetchJsonWithTimeout(
      `${ALLOWED_ORIGIN}/api/v1/health`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      HEALTH_TIMEOUT_MS,
    );
    const healthy =
      res.status === 200 &&
      res.body &&
      res.body.status === 'ok' &&
      res.body.dependencies?.postgres === 'up' &&
      res.body.dependencies?.redis === 'up';
    return {
      ok: Boolean(healthy),
      status: healthy ? 'ok' : `http_${res.status}_${res.body?.status || 'invalid'}`,
      httpStatus: res.status,
      latencyMs: res.latencyMs,
      postgres: res.body?.dependencies?.postgres || 'unknown',
      redis: res.body?.dependencies?.redis || 'unknown',
    };
  } catch (err) {
    return {
      ok: false,
      status: err && err.name === 'AbortError' ? 'timeout' : 'network_error',
      httpStatus: 0,
      latencyMs: HEALTH_TIMEOUT_MS,
      postgres: 'unknown',
      redis: 'unknown',
    };
  }
}

async function resolvePublicDemoEvent() {
  const res = await fetchJsonWithTimeout(
    `${ALLOWED_ORIGIN}/api/v1/events/${ALLOWED_EVENT_SLUG}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    10000,
  );
  if (res.status !== 200 || !res.body || typeof res.body.id !== 'string') {
    throw new Error(`Failed to resolve public event "${ALLOWED_EVENT_SLUG}" (HTTP ${res.status}).`);
  }
  if (res.body.slug !== ALLOWED_EVENT_SLUG || res.body.status !== 'PUBLISHED') {
    throw new Error(
      `Event "${ALLOWED_EVENT_SLUG}" is not PUBLISHED (status=${res.body.status}, slug=${res.body.slug}).`,
    );
  }
  return {
    eventId: res.body.id,
    slug: res.body.slug,
    status: res.body.status,
    lookupMs: res.latencyMs,
  };
}

async function loginOnceDemoCustomer(email, password) {
  const res = await fetchJsonWithTimeout(
    `${ALLOWED_ORIGIN}/api/v1/auth/login`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: ALLOWED_ORIGIN,
      },
      body: JSON.stringify({ email, password }),
    },
    10000,
  );
  if (res.status !== 200 || !res.body || typeof res.body.accessToken !== 'string') {
    throw new Error(`Auth login failed (HTTP ${res.status}); aborting without retry.`);
  }
  if (res.body.user?.role !== 'CUSTOMER') {
    throw new Error(`Expected seeded demo CUSTOMER role, got "${res.body.user?.role || 'unknown'}".`);
  }
  return {
    accessToken: res.body.accessToken,
    expiresInSec: Number(res.body.expiresIn || 0),
    userIdForRedaction: String(res.body.user?.id || ''),
    userNameForRedaction: String(res.body.user?.name || ''),
    loginMs: res.latencyMs,
  };
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function writeCsv(filePath, headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','));
  }
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
}

async function run() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(args.outDir, { recursive: true });

  const runStartIso = utcNow();
  const runStartPerf = performance.now();
  const fdLimits = readFdLimits();
  const minRequiredFds = args.mode === 'load' ? 4096 : 256;
  if (fdLimits.soft !== null && fdLimits.soft < minRequiredFds) {
    throw new Error(
      `Soft FD limit (${fdLimits.soft}) is below required ${minRequiredFds}. Raise ulimit -n before running.`,
    );
  }

  const tfCheck = verifyTerraformSite(args.skipTfCheck);
  const preHealth = await checkHealth();
  if (!preHealth.ok) {
    throw new Error(`Pre-flight health check failed: ${preHealth.status} (${preHealth.latencyMs}ms).`);
  }

  const eventInfo = await resolvePublicDemoEvent();

  const demoEmail = process.env.DEMO_CUSTOMER_EMAIL || 'customer@tixflow.local';
  let secretObj = loadDemoSecretInternally(args.awsProfile, args.awsRegion, args.ssmParam);
  let password = secretObj.password;
  const secretSource = secretObj.source;
  secretObj = null;

  let authSession;
  try {
    authSession = await loginOnceDemoCustomer(demoEmail, password);
  } finally {
    password = null;
  }

  const sanitize = makeSanitizer([
    authSession.accessToken,
    demoEmail,
    authSession.userIdForRedaction,
    authSession.userNameForRedaction,
  ]);
  const accessToken = authSession.accessToken;
  const expiresInSec = authSession.expiresInSec;
  const loginMs = authSession.loginMs;
  authSession = null;

  const estimatedLoadDurationSec =
    args.mode === 'load'
      ? Math.ceil(2000 / args.rate) + STAGES.reduce((acc, s) => acc + s.holdSec, 0) + 60
      : 30;
  if (expiresInSec > 0 && expiresInSec < estimatedLoadDurationSec) {
    throw new Error(
      `Access token TTL (${expiresInSec}s) is shorter than estimated test duration (${estimatedLoadDurationSec}s).`,
    );
  }

  console.log(
    `[${utcNow()}] mode=${args.mode} target=${ALLOWED_ORIGIN} event=${eventInfo.slug} principal=single-shared-seeded-demo-customer secretSource=${secretSource} loginMs=${loginMs} tokenTtlSec=${expiresInSec} fdSoft=${fdLimits.soft} preHealth=${preHealth.status}(${preHealth.latencyMs}ms)`,
  );

  const sockets = [];
  const state = {
    tearingDown: false,
    aborted: false,
    abortReason: null,
    currentStage: args.mode === 'readiness' ? 'READINESS_1' : STAGES[0].name,
    currentTarget: args.mode === 'readiness' ? 1 : STAGES[0].target,
    currentPhase: 'ramp',
    attempted: 0,
    connectedActive: 0,
    joinedActive: 0,
    peakConnected: 0,
    peakJoined: 0,
    connectErrors: 0,
    joinErrors: 0,
    authFailures: 0,
    unexpectedDisconnects: 0,
    connectLatenciesAll: [],
    joinLatenciesAll: [],
    connectLatenciesWindow: [],
    joinLatenciesWindow: [],
    stageConnectLatencies: [],
    stageJoinLatencies: [],
    errorReasons: {},
    consecutiveHealthFailures: 0,
    consecutiveSlowIntervals: 0,
    healthChecksTotal: 0,
    healthChecksFailed: 0,
    lastHealth: preHealth,
    lastRevision: null,
  };

  function recordErrorReason(kind, rawMsg) {
    const clean = sanitize(`${kind}:${String(rawMsg || 'unknown').slice(0, 120)}`);
    state.errorReasons[clean] = (state.errorReasons[clean] || 0) + 1;
  }

  function triggerAbort(reason) {
    if (state.aborted) return;
    state.aborted = true;
    state.abortReason = sanitize(reason);
    console.error(`[${utcNow()}] ABORT TRIGGERED: ${state.abortReason}`);
  }

  function totalFailures() {
    return state.connectErrors + state.joinErrors + state.unexpectedDisconnects;
  }

  function currentFailureRatePct() {
    if (state.attempted === 0) return 0;
    return Number(((totalFailures() / state.attempted) * 100).toFixed(3));
  }

  function checkFailureAbort() {
    if (state.authFailures > 0) {
      triggerAbort('Authentication failure on WebSocket handshake (no retry policy).');
      return;
    }
    if (args.mode === 'readiness' && totalFailures() > 0) {
      triggerAbort('Readiness 1-socket check encountered an error/disconnect.');
      return;
    }
    if (state.attempted >= 20 && currentFailureRatePct() > FAILURE_ABORT_PCT) {
      triggerAbort(
        `Failure rate ${currentFailureRatePct()}% exceeded ${FAILURE_ABORT_PCT}% threshold (failures=${totalFailures()}, attempted=${state.attempted}).`,
      );
    }
  }

  function spawnSocket(index) {
    state.attempted += 1;
    const connectStart = performance.now();
    const record = {
      index,
      connected: false,
      joined: false,
      failed: false,
      socket: null,
    };

    const socket = io(ALLOWED_ORIGIN, {
      path: '/socket.io',
      transports: ['websocket'],
      forceNew: true,
      multiplex: false,
      reconnection: false,
      timeout: CONNECT_TIMEOUT_MS,
      auth: { token: accessToken },
      extraHeaders: { Origin: ALLOWED_ORIGIN },
    });
    record.socket = socket;
    sockets.push(record);

    const joinPromise = new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      socket.on('connect', () => {
        if (state.tearingDown) {
          done(false);
          return;
        }
        const connectMs = Number((performance.now() - connectStart).toFixed(2));
        record.connected = true;
        state.connectedActive += 1;
        if (state.connectedActive > state.peakConnected) {
          state.peakConnected = state.connectedActive;
        }
        state.connectLatenciesAll.push(connectMs);
        state.connectLatenciesWindow.push(connectMs);
        state.stageConnectLatencies.push(connectMs);

        const joinStart = performance.now();
        socket.timeout(JOIN_TIMEOUT_MS).emit('event:join', { eventId: eventInfo.eventId }, (err, ack) => {
          if (state.tearingDown) {
            done(false);
            return;
          }
          const joinMs = Number((performance.now() - joinStart).toFixed(2));
          if (err) {
            record.failed = true;
            state.joinErrors += 1;
            recordErrorReason('join_timeout', err.message || 'timeout');
            checkFailureAbort();
            done(false);
            return;
          }
          if (!ack || ack.ok !== true || ack.eventId !== eventInfo.eventId) {
            record.failed = true;
            state.joinErrors += 1;
            const msg = ack && ack.message ? ack.message : 'invalid_ack';
            recordErrorReason('join_rejected', msg);
            if (/xác minh|unauth|đăng nhập/i.test(String(msg))) {
              state.authFailures += 1;
            }
            checkFailureAbort();
            done(false);
            return;
          }
          record.joined = true;
          state.joinedActive += 1;
          if (state.joinedActive > state.peakJoined) {
            state.peakJoined = state.joinedActive;
          }
          if (typeof ack.revision === 'number') {
            state.lastRevision = ack.revision;
          }
          state.joinLatenciesAll.push(joinMs);
          state.joinLatenciesWindow.push(joinMs);
          state.stageJoinLatencies.push(joinMs);
          done(true);
        });
      });

      socket.on('connect_error', (err) => {
        if (state.tearingDown) {
          done(false);
          return;
        }
        record.failed = true;
        state.connectErrors += 1;
        const code = err && err.data && err.data.code ? err.data.code : '';
        const msg = err && err.message ? err.message : 'connect_error';
        recordErrorReason('connect_error', code ? `${code}:${msg}` : msg);
        if (code === 'UNAUTHENTICATED' || /unauth|đăng nhập/i.test(msg)) {
          state.authFailures += 1;
        }
        checkFailureAbort();
        done(false);
      });

      socket.on('disconnect', (reason) => {
        const wasConnected = record.connected;
        const wasJoined = record.joined;
        record.connected = false;
        record.joined = false;
        if (wasConnected) state.connectedActive = Math.max(0, state.connectedActive - 1);
        if (wasJoined) state.joinedActive = Math.max(0, state.joinedActive - 1);

        if (!state.tearingDown) {
          state.unexpectedDisconnects += 1;
          recordErrorReason('disconnect', reason);
          checkFailureAbort();
        }
        done(false);
      });
    });

    return joinPromise;
  }

  const metricsRows = [];
  let samplerRunning = false;
  let samplerTimer = null;

  async function sampleOnce() {
    if (samplerRunning) return;
    samplerRunning = true;
    try {
      const health = await checkHealth();
      state.healthChecksTotal += 1;
      if (!health.ok) {
        state.healthChecksFailed += 1;
        state.consecutiveHealthFailures += 1;
      } else {
        state.consecutiveHealthFailures = 0;
      }
      state.lastHealth = health;

      const winConnectP50 = percentile(state.connectLatenciesWindow, 50);
      const winConnectP95 = percentile(state.connectLatenciesWindow, 95);
      const winJoinP50 = percentile(state.joinLatenciesWindow, 50);
      const winJoinP95 = percentile(state.joinLatenciesWindow, 95);
      state.connectLatenciesWindow = [];
      state.joinLatenciesWindow = [];

      const isSlow =
        health.latencyMs > SLOW_HEALTH_MS ||
        (winConnectP95 !== null && winConnectP95 > SLOW_SOCKET_P95_MS) ||
        (winJoinP95 !== null && winJoinP95 > SLOW_SOCKET_P95_MS);
      if (isSlow) {
        state.consecutiveSlowIntervals += 1;
      } else {
        state.consecutiveSlowIntervals = 0;
      }

      const mem = getMemoryMb();
      const openFds = countOpenFds();
      const elapsedS = Number(((performance.now() - runStartPerf) / 1000).toFixed(1));
      const failPct = currentFailureRatePct();

      const row = {
        utc_ts: utcNow(),
        elapsed_s: elapsedS,
        stage_name: state.currentStage,
        stage_target: state.currentTarget,
        phase: state.currentPhase,
        attempted: state.attempted,
        connected_active: state.connectedActive,
        joined_active: state.joinedActive,
        connect_errors: state.connectErrors,
        join_errors: state.joinErrors,
        disconnects_unexpected: state.unexpectedDisconnects,
        failure_rate_pct: failPct,
        connect_p50_ms: winConnectP50 ?? '',
        connect_p95_ms: winConnectP95 ?? '',
        join_p50_ms: winJoinP50 ?? '',
        join_p95_ms: winJoinP95 ?? '',
        health_status: health.status,
        health_ms: health.latencyMs,
        rss_mb: mem.rssMb,
        heap_used_mb: mem.heapUsedMb,
        open_fds: openFds,
      };
      metricsRows.push(row);

      console.log(
        `[${row.utc_ts}] ${row.stage_name}/${row.phase} conn=${row.connected_active}/${row.stage_target} joined=${row.joined_active} err=${row.connect_errors}/${row.join_errors} disc=${row.disconnects_unexpected} fail=${row.failure_rate_pct}% health=${row.health_status}(${row.health_ms}ms) rss=${row.rss_mb}MB fds=${row.open_fds}`,
      );

      if (!state.tearingDown) {
        if (state.consecutiveHealthFailures >= HEALTH_CONSECUTIVE_FAIL_LIMIT) {
          triggerAbort(
            `${state.consecutiveHealthFailures} consecutive health check failures (last=${health.status}).`,
          );
        } else if (state.consecutiveSlowIntervals >= SLOW_CONSECUTIVE_LIMIT) {
          triggerAbort(
            `Sustained slowdown across ${state.consecutiveSlowIntervals} consecutive 5s intervals (healthMs=${health.latencyMs}, connP95=${winConnectP95}, joinP95=${winJoinP95}).`,
          );
        } else {
          checkFailureAbort();
        }
      }
    } finally {
      samplerRunning = false;
    }
  }

  async function teardownAndVerify() {
    state.tearingDown = true;
    state.currentPhase = 'teardown';
    const teardownStart = performance.now();

    const batchSize = 100;
    for (let i = 0; i < sockets.length; i += batchSize) {
      const batch = sockets.slice(i, i + batchSize);
      for (const rec of batch) {
        try {
          rec.socket.removeAllListeners('connect_error');
          rec.socket.disconnect();
        } catch {
          // ignore disconnect errors during teardown
        }
      }
      if (i + batchSize < sockets.length) {
        await sleep(50);
      }
    }

    const waitDeadline = performance.now() + 10000;
    while ((state.connectedActive > 0 || state.joinedActive > 0) && performance.now() < waitDeadline) {
      await sleep(100);
    }

    const teardownMs = Number((performance.now() - teardownStart).toFixed(1));
    const postHealthImmediate = await checkHealth();
    await sleep(5000);
    const postHealthSettled = await checkHealth();
    return {
      teardownMs,
      remainingConnected: state.connectedActive,
      remainingJoined: state.joinedActive,
      postHealthImmediate,
      postHealthSettled,
      openFdsAfterTeardown: countOpenFds(),
    };
  }

  const stageSummaries = [];

  if (args.mode === 'readiness') {
    const joinOk = await spawnSocket(1);
    const readyHealth = await checkHealth();
    let stableFor5s = false;
    if (joinOk && !state.aborted) {
      await sleep(5000);
      stableFor5s = state.connectedActive === 1 && state.joinedActive === 1 && totalFailures() === 0;
    }
    const teardown = await teardownAndVerify();
    const passed =
      Boolean(joinOk) &&
      stableFor5s &&
      !state.aborted &&
      readyHealth.ok &&
      teardown.remainingConnected === 0 &&
      teardown.remainingJoined === 0 &&
      teardown.postHealthImmediate.ok &&
      teardown.postHealthSettled.ok;

    const readinessSummary = {
      mode: 'readiness',
      startedUtc: runStartIso,
      finishedUtc: utcNow(),
      targetOrigin: ALLOWED_ORIGIN,
      terraformSiteVerified: tfCheck.checked && tfCheck.matchesAllowed,
      eventSlug: eventInfo.slug,
      eventId: eventInfo.eventId,
      eventStatus: eventInfo.status,
      principalMode: 'single-shared-seeded-demo-customer',
      principalNote:
        'Single normal POST /api/v1/auth/login with authorized seeded demo CUSTOMER account; no tokens, passwords, or user identifiers logged or saved.',
      readOnlyOperations: ['GET /api/v1/health', `GET /api/v1/events/${ALLOWED_EVENT_SLUG}`, 'POST /api/v1/auth/login (once)', 'socket.io connect (websocket)', 'event:join (ack verified)'],
      fdLimits,
      memoryMb: getMemoryMb(),
      preHealth,
      loginMs,
      tokenExpiresInSec: expiresInSec,
      socketResult: {
        attempted: state.attempted,
        joinAckOk: Boolean(joinOk),
        stableFor5s,
        eventRevision: state.lastRevision,
        connectMs: state.connectLatenciesAll[0] ?? null,
        joinMs: state.joinLatenciesAll[0] ?? null,
        connectErrors: state.connectErrors,
        joinErrors: state.joinErrors,
        unexpectedDisconnects: state.unexpectedDisconnects,
        errorReasons: state.errorReasons,
      },
      duringCheckHealth: readyHealth,
      teardown,
      aborted: state.aborted,
      abortReason: state.abortReason,
      passed,
    };

    const outPath = path.join(args.outDir, 'readiness-summary.json');
    fs.writeFileSync(outPath, JSON.stringify(readinessSummary, null, 2) + '\n', 'utf8');
    console.log(`[${utcNow()}] READINESS ${passed ? 'PASS' : 'FAIL'} -> ${outPath}`);
    if (!passed) process.exitCode = 1;
    return;
  }

  // Load mode: 100 -> 500 -> 1000 -> 1500 -> 2000
  samplerTimer = setInterval(() => {
    void sampleOnce();
  }, SAMPLE_INTERVAL_MS);

  const rampStepMs = Math.ceil(1000 / args.rate);
  let nextSocketIndex = 1;

  try {
    await sampleOnce();

    for (const stage of STAGES) {
      if (state.aborted) break;

      const stageStartUtc = utcNow();
      const stageStartAttempted = state.attempted;
      const stageStartConnErr = state.connectErrors;
      const stageStartJoinErr = state.joinErrors;
      const stageStartDisc = state.unexpectedDisconnects;
      state.stageConnectLatencies = [];
      state.stageJoinLatencies = [];

      state.currentStage = stage.name;
      state.currentTarget = stage.target;
      state.currentPhase = 'ramp';

      let stagePeakConnected = state.connectedActive;
      let stagePeakJoined = state.joinedActive;
      const inFlight = [];

      while (sockets.length < stage.target && !state.aborted) {
        const p = spawnSocket(nextSocketIndex++);
        inFlight.push(p);
        if (state.connectedActive > stagePeakConnected) stagePeakConnected = state.connectedActive;
        if (state.joinedActive > stagePeakJoined) stagePeakJoined = state.joinedActive;
        await sleep(rampStepMs);
      }

      if (!state.aborted && inFlight.length > 0) {
        await Promise.race([Promise.allSettled(inFlight), sleep(10000)]);
      }

      if (!state.aborted) {
        state.currentPhase = 'hold';
        const holdEnd = performance.now() + stage.holdSec * 1000;
        while (performance.now() < holdEnd && !state.aborted) {
          if (state.connectedActive > stagePeakConnected) stagePeakConnected = state.connectedActive;
          if (state.joinedActive > stagePeakJoined) stagePeakJoined = state.joinedActive;
          await sleep(1000);
        }
      }

      const stageAttempted = state.attempted - stageStartAttempted;
      const stageConnErr = state.connectErrors - stageStartConnErr;
      const stageJoinErr = state.joinErrors - stageStartJoinErr;
      const stageDisc = state.unexpectedDisconnects - stageStartDisc;
      const stageFailures = stageConnErr + stageJoinErr + stageDisc;

      stageSummaries.push({
        stage_name: stage.name,
        target_sockets: stage.target,
        hold_sec: stage.holdSec,
        start_utc: stageStartUtc,
        end_utc: utcNow(),
        new_sockets_attempted: stageAttempted,
        peak_connected: Math.max(stagePeakConnected, state.connectedActive),
        peak_joined: Math.max(stagePeakJoined, state.joinedActive),
        end_connected: state.connectedActive,
        end_joined: state.joinedActive,
        stage_connect_errors: stageConnErr,
        stage_join_errors: stageJoinErr,
        stage_unexpected_disconnects: stageDisc,
        stage_failure_rate_pct: Number(((stageFailures / Math.max(stage.target, 1)) * 100).toFixed(3)),
        cumulative_failure_rate_pct: currentFailureRatePct(),
        connect_p50_ms: percentile(state.stageConnectLatencies, 50) ?? '',
        connect_p95_ms: percentile(state.stageConnectLatencies, 95) ?? '',
        connect_max_ms: state.stageConnectLatencies.length
          ? Number(Math.max(...state.stageConnectLatencies).toFixed(2))
          : '',
        join_p50_ms: percentile(state.stageJoinLatencies, 50) ?? '',
        join_p95_ms: percentile(state.stageJoinLatencies, 95) ?? '',
        join_max_ms: state.stageJoinLatencies.length
          ? Number(Math.max(...state.stageJoinLatencies).toFixed(2))
          : '',
        aborted_in_stage: state.aborted,
      });
    }
  } finally {
    if (samplerTimer) clearInterval(samplerTimer);
  }

  const teardown = await teardownAndVerify();
  await sampleOnce();

  const metricsHeaders = [
    'utc_ts',
    'elapsed_s',
    'stage_name',
    'stage_target',
    'phase',
    'attempted',
    'connected_active',
    'joined_active',
    'connect_errors',
    'join_errors',
    'disconnects_unexpected',
    'failure_rate_pct',
    'connect_p50_ms',
    'connect_p95_ms',
    'join_p50_ms',
    'join_p95_ms',
    'health_status',
    'health_ms',
    'rss_mb',
    'heap_used_mb',
    'open_fds',
  ];
  const stageHeaders = [
    'stage_name',
    'target_sockets',
    'hold_sec',
    'start_utc',
    'end_utc',
    'new_sockets_attempted',
    'peak_connected',
    'peak_joined',
    'end_connected',
    'end_joined',
    'stage_connect_errors',
    'stage_join_errors',
    'stage_unexpected_disconnects',
    'stage_failure_rate_pct',
    'cumulative_failure_rate_pct',
    'connect_p50_ms',
    'connect_p95_ms',
    'connect_max_ms',
    'join_p50_ms',
    'join_p95_ms',
    'join_max_ms',
    'aborted_in_stage',
  ];

  const metricsCsvPath = path.join(args.outDir, 'metrics-5s.csv');
  const stageCsvPath = path.join(args.outDir, 'stage-summary.csv');
  const summaryJsonPath = path.join(args.outDir, 'summary.json');
  const summaryMdPath = path.join(args.outDir, 'summary.md');

  writeCsv(metricsCsvPath, metricsHeaders, metricsRows);
  writeCsv(stageCsvPath, stageHeaders, stageSummaries);

  const passed =
    !state.aborted &&
    currentFailureRatePct() <= FAILURE_ABORT_PCT &&
    state.peakJoined >= 1980 &&
    teardown.remainingConnected === 0 &&
    teardown.remainingJoined === 0 &&
    teardown.postHealthImmediate.ok &&
    teardown.postHealthSettled.ok;

  const summary = {
    mode: 'load',
    startedUtc: runStartIso,
    finishedUtc: utcNow(),
    elapsedSec: Number(((performance.now() - runStartPerf) / 1000).toFixed(1)),
    targetOrigin: ALLOWED_ORIGIN,
    terraformSiteVerified: tfCheck.checked && tfCheck.matchesAllowed,
    eventSlug: eventInfo.slug,
    eventId: eventInfo.eventId,
    principalMode: 'single-shared-seeded-demo-customer',
    principalNote:
      'All concurrent WebSocket connections authenticated with the same authorized seeded demo CUSTOMER principal obtained via one normal POST /api/v1/auth/login; no holds, writes, bypasses, or PII/tokens logged or saved.',
    rampRatePerSec: args.rate,
    fdLimits,
    preHealth,
    loginMs,
    tokenExpiresInSec: expiresInSec,
    totals: {
      attempted: state.attempted,
      peakConnected: state.peakConnected,
      peakJoined: state.peakJoined,
      connectErrors: state.connectErrors,
      joinErrors: state.joinErrors,
      authFailures: state.authFailures,
      unexpectedDisconnects: state.unexpectedDisconnects,
      failureRatePct: currentFailureRatePct(),
      connectP50Ms: percentile(state.connectLatenciesAll, 50),
      connectP95Ms: percentile(state.connectLatenciesAll, 95),
      joinP50Ms: percentile(state.joinLatenciesAll, 50),
      joinP95Ms: percentile(state.joinLatenciesAll, 95),
      healthChecksTotal: state.healthChecksTotal,
      healthChecksFailed: state.healthChecksFailed,
      errorReasons: state.errorReasons,
    },
    stages: stageSummaries,
    teardown,
    aborted: state.aborted,
    abortReason: state.abortReason,
    passed,
  };

  fs.writeFileSync(summaryJsonPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');

  const mdLines = [
    '# WebSocket Seat-View Concurrency Load Test Summary',
    '',
    `- **Result**: ${passed ? 'PASS' : 'FAIL'}${state.aborted ? ` (ABORTED: ${state.abortReason})` : ''}`,
    `- **Target**: ${ALLOWED_ORIGIN} (Terraform verified: ${tfCheck.checked && tfCheck.matchesAllowed})`,
    `- **Event**: \`${eventInfo.slug}\` (\`${eventInfo.eventId}\`) — read-only \`event:join\` ack only, no holds or writes`,
    `- **Principal**: Single shared authorized seeded demo CUSTOMER principal across all connections (one normal login, no tokens/passwords/user identifiers stored)`,
    `- **Window (UTC)**: ${summary.startedUtc} -> ${summary.finishedUtc} (${summary.elapsedSec}s)`,
    `- **Ramp rate**: ${args.rate} new sockets/sec (limit <= 15/sec)`,
    `- **Peak connected / joined**: ${summary.totals.peakConnected} / ${summary.totals.peakJoined} (attempted: ${summary.totals.attempted})`,
    `- **Failures**: connectErrors=${summary.totals.connectErrors}, joinErrors=${summary.totals.joinErrors}, unexpectedDisconnects=${summary.totals.unexpectedDisconnects}, failureRate=${summary.totals.failureRatePct}%`,
    `- **Latency**: connect p50=${summary.totals.connectP50Ms}ms p95=${summary.totals.connectP95Ms}ms | join p50=${summary.totals.joinP50Ms}ms p95=${summary.totals.joinP95Ms}ms`,
    `- **Health checks**: ${summary.totals.healthChecksTotal - summary.totals.healthChecksFailed}/${summary.totals.healthChecksTotal} ok`,
    `- **Teardown**: remainingConnected=${teardown.remainingConnected}, remainingJoined=${teardown.remainingJoined}, postHealthImmediate=${teardown.postHealthImmediate.status} (${teardown.postHealthImmediate.latencyMs}ms), postHealthSettled=${teardown.postHealthSettled.status} (${teardown.postHealthSettled.latencyMs}ms)`,
    '',
    '## Stage Summary',
    '',
    '| Stage | Target | Hold (s) | Peak Conn | Peak Joined | Conn Err | Join Err | Unexp Disc | Cum Fail % | Conn p95 (ms) | Join p95 (ms) |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...stageSummaries.map(
      (s) =>
        `| ${s.stage_name} | ${s.target_sockets} | ${s.hold_sec} | ${s.peak_connected} | ${s.peak_joined} | ${s.stage_connect_errors} | ${s.stage_join_errors} | ${s.stage_unexpected_disconnects} | ${s.cumulative_failure_rate_pct}% | ${s.connect_p95_ms} | ${s.join_p95_ms} |`,
    ),
    '',
  ];
  fs.writeFileSync(summaryMdPath, mdLines.join('\n'), 'utf8');

  console.log(`[${utcNow()}] LOAD ${passed ? 'PASS' : 'FAIL'} -> ${summaryJsonPath}`);
  if (!passed) process.exitCode = 1;
}

run().catch((err) => {
  console.error(`[${utcNow()}] FATAL: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
