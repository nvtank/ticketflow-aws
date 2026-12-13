#!/usr/bin/env python3
"""
Bounded Distributed HTTP Reference Test Orchestrator (AWS ECS Fargate).

Strict Scope & Safety Guardrails:
- Target locked ONLY to verified deployed CloudFront site:
    https://d1umvs3letd44x.cloudfront.net
- AWS profile `tixflow`, region `ap-southeast-1`, account ending in `4773` (verified via STS).
- Default mode is read-only `--mode preflight` (ZERO AWS writes, ZERO load).
- Execution (`--mode run`) requires explicit `--go` flag.
- Launches exactly 2 temporary standalone ECS Fargate tasks (0.25 vCPU / 512 MB each),
  one in each existing private AZ subnet (`assignPublicIp=DISABLED`), using the existing
  ECR Node image, existing web security group (no DB/Redis/API ingress), existing CloudWatch
  log group (`/tixflow72/demo`), NO task role, NO credentials/secrets injected.
- Production rate limits kept intact: normal DNS + CloudFront, no IP spoofing, no IP rotation,
  never retry HTTP 429.
- Public web HTML pages ONLY:
    /, /artists, /events, /artists/blackpink, /events/demo-anh-trai-say-hi
  No API data load except GET /api/v1/health probes every 10s.
- Realistic reading sessions: each generator ramps 1000 independent VUs over ~90s and holds
  120s; each VU visits 2+ pages spaced 55-75s apart.
- Strict cap: 18 RPS per generator (36 RPS combined).
- Auto-abort on:
    * ANY HTTP 429 (zero retries)
    * Rolling 20s error rate > 1.0% (after >= 50 samples)
    * Repeated health probe failures (>= 2 consecutive)
    * Rolling 20s p95 latency > 3000ms (after >= 20 samples)
- Strict cleanup in finally/signal handler: stops both tasks, waits until STOPPED, and
  deregisters ONLY our own temporary task definition revision.
- Writes sanitized UTC JSON/CSV evidence to docs/evidence/booking-2000/web/ (no secrets/PII).
"""

from __future__ import annotations

import argparse
import base64
import csv
import gzip
import json
import math
import os
import signal
import subprocess
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Immutable Scope Constants
# ---------------------------------------------------------------------------
ALLOWED_ORIGIN = "https://d1umvs3letd44x.cloudfront.net"
AWS_PROFILE = "tixflow"
AWS_REGION = "ap-southeast-1"
EXPECTED_ACCOUNT_SUFFIX = "4773"
CLUSTER_NAME = "tixflow72"
WEB_SERVICE_NAME = "web"
TEMP_TASK_FAMILY = "tixflow72-distweb-tmp"
LOG_GROUP_NAME = "/tixflow72/demo"

PUBLIC_HTML_PAGES = (
    "/",
    "/artists",
    "/events",
    "/artists/blackpink",
    "/events/demo-anh-trai-say-hi",
)
HEALTH_PATH = "/api/v1/health"

GENERATOR_COUNT = 2
TASK_CPU = "256"       # 0.25 vCPU
TASK_MEMORY = "512"    # 512 MiB
VUS_PER_GENERATOR = 1000
RAMP_S = 90
HOLD_S = 120
THINK_MIN_S = 55.0
THINK_MAX_S = 75.0
MAX_RPS_PER_GENERATOR = 18.0
HEALTH_INTERVAL_S = 10.0
TICK_INTERVAL_S = 5.0
SYNC_LEAD_S = 55

# ap-southeast-1 Fargate On-Demand pricing (USD)
FARGATE_VCPU_HR_USD = 0.05056
FARGATE_GB_HR_USD = 0.00553
NAT_GB_USD = 0.059
CLOUDFRONT_10K_REQ_USD = 0.012
MAX_BUDGET_USD = 1.00

EVIDENCE_DIR = Path("docs/evidence/booking-2000/web")
EVENT_PREFIX = "DISTWEB_EVENT "


# ---------------------------------------------------------------------------
# Embedded Node 24 Generator Worker (runs inside existing ECR Node image)
# ---------------------------------------------------------------------------
NODE_WORKER_SOURCE = r"""
'use strict';

const https = require('https');
const { URL } = require('url');

const ORIGIN = process.env.TARGET_ORIGIN || '';
if (ORIGIN !== 'https://d1umvs3letd44x.cloudfront.net') {
  console.error('FATAL: Disallowed TARGET_ORIGIN');
  process.exit(2);
}

const GEN_ID = process.env.GEN_ID || 'gen-x';
const GEN_AZ = process.env.GEN_AZ || 'unknown';
const VUS = parseInt(process.env.VUS || '1000', 10);
const RAMP_MS = parseInt(process.env.RAMP_S || '90', 10) * 1000;
const HOLD_MS = parseInt(process.env.HOLD_S || '120', 10) * 1000;
const THINK_MIN_MS = Math.round(parseFloat(process.env.THINK_MIN_S || '55') * 1000);
const THINK_MAX_MS = Math.round(parseFloat(process.env.THINK_MAX_S || '75') * 1000);
const MAX_RPS = parseFloat(process.env.MAX_RPS || '18');
const HEALTH_INTERVAL_MS = parseInt(process.env.HEALTH_INTERVAL_S || '10', 10) * 1000;
const TICK_INTERVAL_MS = parseInt(process.env.TICK_INTERVAL_S || '5', 10) * 1000;
const START_EPOCH_MS = parseInt(process.env.START_EPOCH_MS || String(Date.now() + 2000), 10);
const REQ_TIMEOUT_MS = 12000;

const PAGES = [
  '/',
  '/artists',
  '/events',
  '/artists/blackpink',
  '/events/demo-anh-trai-say-hi',
];
const HEALTH_PATH = '/api/v1/health';
const PREFIX = 'DISTWEB_EVENT ';

function isoNow(ms) {
  return new Date(ms !== undefined ? ms : Date.now()).toISOString();
}

function emit(type, payload) {
  process.stdout.write(PREFIX + JSON.stringify({ type, gen_id: GEN_ID, az: GEN_AZ, ...payload }) + '\n');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function latBucket(ms) {
  const v = Math.max(0, Math.round(ms));
  if (v <= 500) return v;
  if (v <= 2000) return Math.round(v / 5) * 5;
  return Math.round(v / 10) * 10;
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  if (s.length === 1) return Math.round(s[0] * 100) / 100;
  const k = (s.length - 1) * (p / 100);
  const f = Math.floor(k);
  const c = Math.ceil(k);
  if (f === c) return Math.round(s[f] * 100) / 100;
  return Math.round((s[f] + (s[c] - s[f]) * (k - f)) * 100) / 100;
}

// Normal DNS + CloudFront HTTPS agent (no IP rotation, no spoofing)
const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 64,
  maxFreeSockets: 32,
  timeout: REQ_TIMEOUT_MS,
});

// Strict pacer: <= MAX_RPS with zero bursts and 1s sliding window guard
class StrictPacer {
  constructor(maxRps) {
    this.maxRps = maxRps;
    this.minGapMs = 1000 / maxRps;
    this.nextSlotMs = 0;
    this.secondCounts = new Map();
    this.peakRps1s = 0;
  }

  async acquire(shouldStop) {
    while (!shouldStop()) {
      const now = Date.now();
      const target = Math.max(now, this.nextSlotMs);
      const secKey = Math.floor(target / 1000);
      const usedInSec = this.secondCounts.get(secKey) || 0;
      if (usedInSec >= Math.floor(this.maxRps)) {
        const nextSecStart = (secKey + 1) * 1000;
        this.nextSlotMs = nextSecStart;
        await sleep(Math.min(nextSecStart - now, 200));
        continue;
      }
      this.secondCounts.set(secKey, usedInSec + 1);
      if (usedInSec + 1 > this.peakRps1s) this.peakRps1s = usedInSec + 1;
      // prune old seconds
      for (const k of this.secondCounts.keys()) {
        if (k < secKey - 5) this.secondCounts.delete(k);
      }
      this.nextSlotMs = target + this.minGapMs;
      const wait = target - now;
      if (wait > 0) {
        await sleep(wait);
      }
      return !shouldStop();
    }
    return false;
  }
}

const pacer = new StrictPacer(MAX_RPS);

let aborted = false;
let abortReason = '';
let abortDetail = '';
let stopped = false;

function triggerAbort(reason, detail) {
  if (aborted) return;
  aborted = true;
  abortReason = reason;
  abortDetail = detail;
  emit('abort', { ts_utc: isoNow(), reason, detail });
}

function httpGet(path, isHealth) {
  return new Promise((resolve) => {
    const url = new URL(path, ORIGIN);
    const t0 = Date.now();
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: 'GET',
        agent,
        timeout: REQ_TIMEOUT_MS,
        headers: {
          Accept: isHealth ? 'application/json' : 'text/html,application/xhtml+xml',
          'User-Agent': 'TickFlow-DistWeb-RefTest/1.0',
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const latencyMs = Date.now() - t0;
          const status = res.statusCode || 0;
          const ct = String(res.headers['content-type'] || '').toLowerCase();
          const body = Buffer.concat(chunks).toString('utf8');
          resolve({ status, ct, body, latencyMs, err: '' });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', (e) => {
      const latencyMs = Date.now() - t0;
      resolve({ status: 0, ct: '', body: '', latencyMs, err: e.code || e.message || 'net_error' });
    });
    req.end();
  });
}

// State tracking
let inFlight = 0;
let peakInFlight = 0;
let peakInFlight5s = 0;

const totalStats = {
  requests: 0,
  ok: 0,
  errors: 0,
  http429: 0,
  bytes: 0,
  statusCounts: {},
  errorCounts: {},
  pageCounts: {},
  latHist: {},
};

const plateauStats = {
  requests: 0,
  ok: 0,
  errors: 0,
  http429: 0,
  latHist: {},
};

const tickBucket = {
  requests: 0,
  ok: 0,
  errors: 0,
  http429: 0,
  lats: [],
  latHist: {},
  distinctVus: new Set(),
};

const rolling20s = []; // { ts, ok, latencyMs }
const vuVisitCounts = new Int32Array(VUS);
const vuActiveTotal = new Set();
const vuActivePlateau = new Set();
let plateauStartMs = 0;
let plateauEndMs = 0;

let consecutiveHealthFailures = 0;
let healthTotal = 0;
let healthOk = 0;

function inc(obj, key) {
  obj[key] = (obj[key] || 0) + 1;
}

function recordHtmlResult(vuId, page, res, finishedMs) {
  const inPlateau = finishedMs >= plateauStartMs && finishedMs <= plateauEndMs;
  let ok = false;
  let errTag = '';

  if (res.status === 429) {
    errTag = 'http_429';
  } else if (res.err) {
    errTag = res.err;
  } else if (res.status !== 200) {
    errTag = 'http_' + res.status;
  } else if (!res.ct.includes('text/html')) {
    errTag = 'bad_content_type';
  } else {
    const low = res.body.toLowerCase();
    if (!low.includes('<!doctype html>') || !low.includes('</html>')) {
      errTag = 'invalid_html';
    } else {
      ok = true;
    }
  }

  totalStats.requests += 1;
  totalStats.bytes += Buffer.byteLength(res.body || '', 'utf8');
  inc(totalStats.statusCounts, String(res.status));
  inc(totalStats.pageCounts, page);
  const b = String(latBucket(res.latencyMs));
  inc(totalStats.latHist, b);

  tickBucket.requests += 1;
  tickBucket.lats.push(res.latencyMs);
  inc(tickBucket.latHist, b);
  tickBucket.distinctVus.add(vuId);

  vuVisitCounts[vuId] += 1;
  vuActiveTotal.add(vuId);
  if (inPlateau) {
    vuActivePlateau.add(vuId);
    plateauStats.requests += 1;
    inc(plateauStats.latHist, b);
  }

  if (ok) {
    totalStats.ok += 1;
    tickBucket.ok += 1;
    if (inPlateau) plateauStats.ok += 1;
  } else {
    totalStats.errors += 1;
    tickBucket.errors += 1;
    inc(totalStats.errorCounts, errTag);
    if (inPlateau) plateauStats.errors += 1;
  }

  if (res.status === 429) {
    totalStats.http429 += 1;
    tickBucket.http429 += 1;
    if (inPlateau) plateauStats.http429 += 1;
    // Never retry 429; abort immediately
    triggerAbort('http_429', `Received HTTP 429 on ${page}`);
  }

  rolling20s.push({ ts: finishedMs, ok, latencyMs: res.latencyMs });
  const cutoff = finishedMs - 20000;
  while (rolling20s.length && rolling20s[0].ts < cutoff) {
    rolling20s.shift();
  }

  if (!aborted && rolling20s.length >= 50) {
    let errs = 0;
    for (let i = 0; i < rolling20s.length; i++) {
      if (!rolling20s[i].ok) errs++;
    }
    const errRate = errs / rolling20s.length;
    if (errRate > 0.01) {
      triggerAbort('error_rate_gt_1pct', `rolling20s_err=${(errRate * 100).toFixed(2)}% (${errs}/${rolling20s.length})`);
    }
  }
  if (!aborted && rolling20s.length >= 20) {
    const p95 = percentile(rolling20s.map((x) => x.latencyMs), 95);
    if (p95 > 3000) {
      triggerAbort('p95_gt_3000ms', `rolling20s_p95=${p95}ms (n=${rolling20s.length})`);
    }
  }
}

async function runVu(vuId, startOffsetMs, endTimeMs) {
  // Deterministic-yet-varied page sequence per VU (visits 2+ distinct pages)
  let pageIdx = (vuId + (GEN_ID.endsWith('b') ? 2 : 0)) % PAGES.length;

  await sleep(startOffsetMs);
  while (!aborted && !stopped && Date.now() < endTimeMs) {
    const acquired = await pacer.acquire(() => aborted || stopped || Date.now() >= endTimeMs);
    if (!acquired) break;

    const page = PAGES[pageIdx % PAGES.length];
    pageIdx += 1 + (vuId % 2);

    inFlight += 1;
    if (inFlight > peakInFlight) peakInFlight = inFlight;
    if (inFlight > peakInFlight5s) peakInFlight5s = inFlight;

    const res = await httpGet(page, false);
    inFlight -= 1;

    recordHtmlResult(vuId, page, res, Date.now());
    if (aborted || stopped) break;

    const thinkMs = THINK_MIN_MS + Math.floor(Math.random() * (THINK_MAX_MS - THINK_MIN_MS + 1));
    if (Date.now() + thinkMs >= endTimeMs) break;
    await sleep(thinkMs);
  }
}

async function healthLoop(endTimeMs) {
  while (!aborted && !stopped && Date.now() < endTimeMs) {
    const tStart = Date.now();
    const res = await httpGet(HEALTH_PATH, true);
    healthTotal += 1;
    let ok = false;
    let pg = '';
    let redis = '';
    let err = res.err || '';

    if (res.status === 429) {
      err = 'http_429';
      triggerAbort('http_429', 'Received HTTP 429 on health probe');
    } else if (res.status === 200) {
      try {
        const data = JSON.parse(res.body);
        const deps = (data && data.dependencies) || {};
        pg = String(deps.postgres || '');
        redis = String(deps.redis || '');
        if (data && data.status === 'ok' && pg === 'up' && redis === 'up') {
          ok = true;
        } else {
          err = `unhealthy:pg=${pg},redis=${redis}`;
        }
      } catch {
        err = 'invalid_json';
      }
    } else if (!err) {
      err = 'http_' + res.status;
    }

    if (ok) {
      healthOk += 1;
      consecutiveHealthFailures = 0;
    } else {
      consecutiveHealthFailures += 1;
    }

    emit('health', {
      ts_utc: isoNow(),
      ok,
      status: res.status,
      latency_ms: res.latencyMs,
      pg,
      redis,
      err,
      consecutive_failures: consecutiveHealthFailures,
    });

    if (consecutiveHealthFailures >= 2) {
      triggerAbort('repeated_health_failure', `consecutive_failures=${consecutiveHealthFailures}, last_err=${err}`);
      break;
    }

    const elapsed = Date.now() - tStart;
    await sleep(Math.max(500, HEALTH_INTERVAL_MS - elapsed));
  }
}

async function tickLoop(rampStartMs, endTimeMs) {
  while (!stopped && Date.now() < endTimeMs + 1000) {
    await sleep(TICK_INTERVAL_MS);
    const now = Date.now();
    const elapsedS = Math.round(((now - rampStartMs) / 1000) * 10) / 10;
    const phase = now < plateauStartMs ? 'ramp' : (now <= plateauEndMs ? 'plateau' : 'drain');

    const reqs = tickBucket.requests;
    const rps = Math.round((reqs / (TICK_INTERVAL_MS / 1000)) * 100) / 100;
    const p50 = percentile(tickBucket.lats, 50);
    const p95 = percentile(tickBucket.lats, 95);
    const p99 = percentile(tickBucket.lats, 99);

    emit('tick_5s', {
      ts_utc: isoNow(now),
      elapsed_s: elapsedS,
      phase,
      requests: reqs,
      ok: tickBucket.ok,
      errors: tickBucket.errors,
      http_429: tickBucket.http429,
      rps,
      p50_ms: p50,
      p95_ms: p95,
      p99_ms: p99,
      in_flight_now: inFlight,
      in_flight_peak_5s: peakInFlight5s,
      active_vus_cumulative: vuActiveTotal.size,
      distinct_vus_in_tick: tickBucket.distinctVus.size,
      lat_hist: tickBucket.latHist,
    });

    tickBucket.requests = 0;
    tickBucket.ok = 0;
    tickBucket.errors = 0;
    tickBucket.http429 = 0;
    tickBucket.lats = [];
    tickBucket.latHist = {};
    tickBucket.distinctVus.clear();
    peakInFlight5s = inFlight;

    if (aborted) break;
  }
}

function histPercentile(hist, p) {
  let total = 0;
  const entries = Object.entries(hist)
    .map(([k, v]) => [Number(k), Number(v)])
    .sort((a, b) => a[0] - b[0]);
  for (const [, c] of entries) total += c;
  if (!total) return 0;
  const target = (p / 100) * total;
  let cum = 0;
  for (const [val, c] of entries) {
    cum += c;
    if (cum >= target) return val;
  }
  return entries[entries.length - 1][0];
}

async function main() {
  const bootMs = Date.now();
  const waitSyncMs = Math.max(0, START_EPOCH_MS - bootMs);
  emit('boot', {
    ts_utc: isoNow(bootMs),
    target_origin: ORIGIN,
    planned_start_utc: isoNow(START_EPOCH_MS),
    wait_sync_ms: waitSyncMs,
    vus: VUS,
    ramp_s: RAMP_MS / 1000,
    hold_s: HOLD_MS / 1000,
    max_rps: MAX_RPS,
  });

  if (waitSyncMs > 0) {
    await sleep(waitSyncMs);
  }

  const rampStartMs = Date.now();
  plateauStartMs = rampStartMs + RAMP_MS;
  plateauEndMs = plateauStartMs + HOLD_MS;

  emit('meta', {
    ts_utc: isoNow(rampStartMs),
    ramp_start_utc: isoNow(rampStartMs),
    plateau_start_utc: isoNow(plateauStartMs),
    plateau_end_utc: isoNow(plateauEndMs),
    ramp_start_ms: rampStartMs,
    plateau_start_ms: plateauStartMs,
    plateau_end_ms: plateauEndMs,
  });

  const healthPromise = healthLoop(plateauEndMs);
  const tickPromise = tickLoop(rampStartMs, plateauEndMs);

  const vuPromises = [];
  const slotMs = RAMP_MS / VUS;
  for (let i = 0; i < VUS; i++) {
    const jitter = Math.random() * Math.min(slotMs, 80);
    const offset = Math.floor(i * slotMs + jitter);
    vuPromises.push(runVu(i, offset, plateauEndMs));
  }

  await Promise.all(vuPromises);
  stopped = true;
  await Promise.allSettled([healthPromise, tickPromise]);

  let vus2Plus = 0;
  for (let i = 0; i < VUS; i++) {
    if (vuVisitCounts[i] >= 2) vus2Plus += 1;
  }

  const finishMs = Date.now();
  emit('summary', {
    ts_utc: isoNow(finishMs),
    ramp_start_utc: isoNow(rampStartMs),
    plateau_start_utc: isoNow(plateauStartMs),
    plateau_end_utc: isoNow(plateauEndMs),
    finished_utc: isoNow(finishMs),
    ramp_start_ms: rampStartMs,
    plateau_start_ms: plateauStartMs,
    plateau_end_ms: plateauEndMs,
    aborted,
    abort_reason: abortReason,
    abort_detail: abortDetail,
    target_vus: VUS,
    distinct_active_vus_total: vuActiveTotal.size,
    distinct_active_vus_plateau: vuActivePlateau.size,
    vus_with_2plus_pages: vus2Plus,
    requests_total: totalStats.requests,
    ok_total: totalStats.ok,
    errors_total: totalStats.errors,
    error_rate_pct: totalStats.requests ? Math.round((totalStats.errors / totalStats.requests) * 10000) / 100 : 0,
    http_429_total: totalStats.http429,
    bytes_total: totalStats.bytes,
    peak_in_flight: peakInFlight,
    peak_rps_1s: pacer.peakRps1s,
    p50_ms: histPercentile(totalStats.latHist, 50),
    p95_ms: histPercentile(totalStats.latHist, 95),
    p99_ms: histPercentile(totalStats.latHist, 99),
    plateau_requests: plateauStats.requests,
    plateau_ok: plateauStats.ok,
    plateau_errors: plateauStats.errors,
    plateau_p50_ms: histPercentile(plateauStats.latHist, 50),
    plateau_p95_ms: histPercentile(plateauStats.latHist, 95),
    plateau_p99_ms: histPercentile(plateauStats.latHist, 99),
    status_counts: totalStats.statusCounts,
    error_counts: totalStats.errorCounts,
    page_counts: totalStats.pageCounts,
    health_probes_total: healthTotal,
    health_probes_ok: healthOk,
    lat_hist: totalStats.latHist,
    plateau_lat_hist: plateauStats.latHist,
  });

  agent.destroy();
  process.exit(aborted ? 1 : 0);
}

process.on('SIGTERM', () => {
  triggerAbort('sigterm', 'Received SIGTERM');
  stopped = true;
});

main().catch((err) => {
  emit('abort', { ts_utc: isoNow(), reason: 'unhandled_exception', detail: String(err && err.message ? err.message : err) });
  process.exit(2);
});
"""


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def aws_cli(args: list[str], *, allow_fail: bool = False) -> Any:
    cmd = ["aws", "--profile", AWS_PROFILE, "--region", AWS_REGION, *args, "--output", "json"]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        if allow_fail:
            return None
        raise RuntimeError(f"AWS CLI failed ({' '.join(args[:3])}): {proc.stderr.strip()}")
    out = proc.stdout.strip()
    return json.loads(out) if out else {}


def hist_percentile(hist: dict[str, int], p: float) -> float:
    entries = sorted((float(k), int(v)) for k, v in hist.items() if int(v) > 0)
    total = sum(v for _, v in entries)
    if total == 0:
        return 0.0
    target = (p / 100.0) * total
    cum = 0
    for val, count in entries:
        cum += count
        if cum >= target:
            return val
    return entries[-1][0]


def merge_hists(hists: list[dict[str, int]]) -> dict[str, int]:
    merged: dict[str, int] = defaultdict(int)
    for h in hists:
        for k, v in h.items():
            merged[str(k)] += int(v)
    return dict(merged)


def build_worker_command() -> list[str]:
    gz = gzip.compress(NODE_WORKER_SOURCE.encode("utf-8"), compresslevel=9)
    b64 = base64.b64encode(gz).decode("ascii")
    bootstrap = (
        "const z=require('zlib');"
        "const s=z.gunzipSync(Buffer.from(process.argv[1],'base64')).toString('utf8');"
        "new Function('require','process','console','Buffer','setTimeout','clearTimeout',s)"
        "(require,process,console,Buffer,setTimeout,clearTimeout);"
    )
    return ["node", "-e", bootstrap, b64]


# ---------------------------------------------------------------------------
# Read-Only Discovery, Quota & Cost Preflight
# ---------------------------------------------------------------------------
def run_preflight() -> dict[str, Any]:
    if ALLOWED_ORIGIN != "https://d1umvs3letd44x.cloudfront.net":
        raise RuntimeError("Target origin integrity check failed")

    # 1. Verify AWS Account suffix
    ident = aws_cli(["sts", "get-caller-identity"])
    account_id = str(ident.get("Account", ""))
    if not account_id.endswith(EXPECTED_ACCOUNT_SUFFIX):
        raise RuntimeError(
            f"Account mismatch: expected suffix {EXPECTED_ACCOUNT_SUFFIX}, got ****{account_id[-4:]}"
        )

    # 2. Discover existing ECS web service, private subnets, and SG
    svc_resp = aws_cli(["ecs", "describe-services", "--cluster", CLUSTER_NAME, "--services", WEB_SERVICE_NAME])
    services = svc_resp.get("services", [])
    if not services:
        raise RuntimeError(f"ECS service {WEB_SERVICE_NAME} not found in cluster {CLUSTER_NAME}")
    web_svc = services[0]
    awsvpc = web_svc["networkConfiguration"]["awsvpcConfiguration"]
    subnet_ids = list(awsvpc.get("subnets", []))
    sg_ids = list(awsvpc.get("securityGroups", []))
    if awsvpc.get("assignPublicIp") != "DISABLED":
        raise RuntimeError("Expected web service assignPublicIp=DISABLED (private subnets)")

    # Verify 2 distinct private AZ subnets
    sub_resp = aws_cli(["ec2", "describe-subnets", "--subnet-ids", *subnet_ids])
    az_subnets: list[dict[str, str]] = []
    seen_azs: set[str] = set()
    for s in sorted(sub_resp.get("Subnets", []), key=lambda x: x["AvailabilityZone"]):
        az = s["AvailabilityZone"]
        if s.get("MapPublicIpOnLaunch"):
            raise RuntimeError(f"Subnet {s['SubnetId']} has MapPublicIpOnLaunch=true; private subnet required")
        if az not in seen_azs:
            seen_azs.add(az)
            az_subnets.append({"subnet_id": s["SubnetId"], "az": az})
    if len(az_subnets) != GENERATOR_COUNT:
        raise RuntimeError(f"Expected {GENERATOR_COUNT} distinct private AZ subnets, found {len(az_subnets)}")

    # 3. Discover existing web task definition (ECR Node image, execution role, log group)
    web_td_arn = web_svc["taskDefinition"]
    td_resp = aws_cli(["ecs", "describe-task-definition", "--task-definition", web_td_arn])
    td = td_resp["taskDefinition"]
    container = td["containerDefinitions"][0]
    ecr_image = container["image"]
    execution_role_arn = td["executionRoleArn"]
    log_opts = container.get("logConfiguration", {}).get("options", {})
    log_group = log_opts.get("awslogs-group", "")
    if log_group != LOG_GROUP_NAME:
        raise RuntimeError(f"Expected existing log group {LOG_GROUP_NAME}, got {log_group}")

    # 4. Check currently running Fargate vCPUs in cluster
    task_arns = aws_cli(["ecs", "list-tasks", "--cluster", CLUSTER_NAME]).get("taskArns", [])
    running_vcpus = 0.0
    if task_arns:
        tasks_desc = aws_cli(["ecs", "describe-tasks", "--cluster", CLUSTER_NAME, "--tasks", *task_arns])
        for t in tasks_desc.get("tasks", []):
            if t.get("launchType") == "FARGATE" and t.get("lastStatus") in ("PROVISIONING", "PENDING", "RUNNING"):
                running_vcpus += int(t.get("cpu", "0")) / 1024.0

    # 5. Check Fargate On-Demand vCPU Service Quota
    quotas_resp = aws_cli(["service-quotas", "list-service-quotas", "--service-code", "fargate"])
    fargate_od_vcpu_quota = None
    fargate_burst_rate = None
    for q in quotas_resp.get("Quotas", []):
        if q.get("QuotaCode") == "L-3032A538":
            fargate_od_vcpu_quota = float(q.get("Value", 0.0))
        elif q.get("QuotaCode") == "L-6BAD92DD":
            fargate_burst_rate = float(q.get("Value", 0.0))

    needed_vcpus = GENERATOR_COUNT * (int(TASK_CPU) / 1024.0)
    projected_vcpus = round(running_vcpus + needed_vcpus, 3)
    headroom_vcpus = round((fargate_od_vcpu_quota or 0.0) - projected_vcpus, 3)
    quota_ok = fargate_od_vcpu_quota is not None and projected_vcpus <= fargate_od_vcpu_quota

    # 6. Cost estimate (< USD 1.00)
    est_duration_hr = 6.0 / 60.0  # ~6 min (sync + 90s ramp + 120s hold + teardown)
    est_fargate_usd = (
        needed_vcpus * FARGATE_VCPU_HR_USD * est_duration_hr
        + (GENERATOR_COUNT * (int(TASK_MEMORY) / 1024.0)) * FARGATE_GB_HR_USD * est_duration_hr
    )
    est_requests = int(GENERATOR_COUNT * 15.5 * (RAMP_S + HOLD_S))
    est_nat_gb = (est_requests * 55 * 1024) / (1024 ** 3)  # ~55 KB avg HTML
    est_nat_usd = est_nat_gb * NAT_GB_USD
    est_cf_usd = (est_requests / 10000.0) * CLOUDFRONT_10K_REQ_USD
    est_total_usd = round(est_fargate_usd + est_nat_usd + est_cf_usd, 4)
    budget_ok = est_total_usd < MAX_BUDGET_USD

    # Redact full account ID from saved evidence
    redacted_image = ecr_image.replace(account_id, f"****{EXPECTED_ACCOUNT_SUFFIX}")
    redacted_exec_role = execution_role_arn.replace(account_id, f"****{EXPECTED_ACCOUNT_SUFFIX}")

    worker_cmd = build_worker_command()
    worker_b64_len = len(worker_cmd[3])

    return {
        "checked_utc": utc_now_iso(),
        "mode": "preflight_readonly",
        "aws_writes_performed": False,
        "load_sent": False,
        "target_origin": ALLOWED_ORIGIN,
        "pages": list(PUBLIC_HTML_PAGES),
        "health_probe_path": HEALTH_PATH,
        "health_probe_interval_s": HEALTH_INTERVAL_S,
        "aws_region": AWS_REGION,
        "aws_profile": AWS_PROFILE,
        "account_suffix": EXPECTED_ACCOUNT_SUFFIX,
        "cluster": CLUSTER_NAME,
        "generators": [
            {"gen_id": "gen-a", "az": az_subnets[0]["az"], "subnet_id": az_subnets[0]["subnet_id"]},
            {"gen_id": "gen-b", "az": az_subnets[1]["az"], "subnet_id": az_subnets[1]["subnet_id"]},
        ],
        "security_groups": sg_ids,
        "assign_public_ip": "DISABLED",
        "task_role_arn": None,
        "credentials_injected": False,
        "ecr_image_redacted": redacted_image,
        "execution_role_redacted": redacted_exec_role,
        "log_group": LOG_GROUP_NAME,
        "task_cpu": TASK_CPU,
        "task_memory": TASK_MEMORY,
        "worker_payload_b64_bytes": worker_b64_len,
        "session_profile": {
            "vus_per_generator": VUS_PER_GENERATOR,
            "total_vus": VUS_PER_GENERATOR * GENERATOR_COUNT,
            "ramp_s": RAMP_S,
            "hold_s": HOLD_S,
            "think_time_s": [THINK_MIN_S, THINK_MAX_S],
            "strict_rps_cap_per_generator": MAX_RPS_PER_GENERATOR,
            "abort_rules": ["http_429_no_retry", "rolling_20s_error_gt_1pct", "repeated_health_failure_ge_2", "rolling_20s_p95_gt_3000ms"],
        },
        "quota": {
            "fargate_ondemand_vcpu_limit": fargate_od_vcpu_quota,
            "fargate_burst_launch_rate": fargate_burst_rate,
            "currently_running_vcpus": round(running_vcpus, 3),
            "additional_vcpus_needed": needed_vcpus,
            "projected_total_vcpus": projected_vcpus,
            "headroom_vcpus": headroom_vcpus,
            "quota_ok": quota_ok,
        },
        "cost_estimate_usd": {
            "fargate_compute": round(est_fargate_usd, 4),
            "nat_processing": round(est_nat_usd, 4),
            "cloudfront_requests": round(est_cf_usd, 4),
            "estimated_total_usd": est_total_usd,
            "budget_limit_usd": MAX_BUDGET_USD,
            "budget_ok": budget_ok,
        },
        # Internal fields stripped before writing to disk
        "_internal": {
            "ecr_image": ecr_image,
            "execution_role_arn": execution_role_arn,
            "account_id": account_id,
        },
    }


def sanitize_preflight(pf: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in pf.items() if not k.startswith("_")}


# ---------------------------------------------------------------------------
# CloudWatch Log Collector
# ---------------------------------------------------------------------------
def fetch_stream_events(stream_name: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    next_token: str | None = None
    for _ in range(30):
        args = [
            "logs", "get-log-events",
            "--log-group-name", LOG_GROUP_NAME,
            "--log-stream-name", stream_name,
            "--start-from-head",
        ]
        if next_token:
            args += ["--next-token", next_token]
        resp = aws_cli(args, allow_fail=True)
        if not resp:
            break
        batch = resp.get("events", [])
        for ev in batch:
            msg = ev.get("message", "")
            if msg.startswith(EVENT_PREFIX):
                try:
                    events.append(json.loads(msg[len(EVENT_PREFIX):]))
                except json.JSONDecodeError:
                    pass
        new_token = resp.get("nextForwardToken")
        if not batch or new_token == next_token:
            break
        next_token = new_token
    return events


# ---------------------------------------------------------------------------
# Distributed Run Execution (ONLY when --mode run --go is passed)
# ---------------------------------------------------------------------------
def run_distributed_test(out_dir: Path) -> int:
    pf = run_preflight()
    if not pf["quota"]["quota_ok"]:
        raise RuntimeError(f"Insufficient Fargate vCPU quota: {pf['quota']}")
    if not pf["cost_estimate_usd"]["budget_ok"]:
        raise RuntimeError(f"Estimated cost exceeds ${MAX_BUDGET_USD}: {pf['cost_estimate_usd']}")

    internal = pf["_internal"]
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    stream_prefix = f"distweb-{run_id}"
    worker_cmd = build_worker_command()

    temp_td_arn: str | None = None
    launched_tasks: list[dict[str, str]] = []
    cleanup_report: dict[str, Any] = {
        "tasks_stopped": [],
        "task_definition_deregistered": False,
        "deregistered_revision": None,
    }

    stop_requested = False

    def handle_sig(signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True
        print(f"\n[signal {signum}] Stopping temporary Fargate tasks and cleaning up...", flush=True)

    signal.signal(signal.SIGINT, handle_sig)
    signal.signal(signal.SIGTERM, handle_sig)

    try:
        # 1. Register temporary task definition (NO taskRoleArn, NO secrets/credentials)
        td_payload = {
            "family": TEMP_TASK_FAMILY,
            "networkMode": "awsvpc",
            "requiresCompatibilities": ["FARGATE"],
            "cpu": TASK_CPU,
            "memory": TASK_MEMORY,
            "executionRoleArn": internal["execution_role_arn"],
            "containerDefinitions": [
                {
                    "name": "gen",
                    "image": internal["ecr_image"],
                    "essential": True,
                    "command": worker_cmd,
                    "environment": [
                        {"name": "NODE_ENV", "value": "production"},
                        {"name": "TARGET_ORIGIN", "value": ALLOWED_ORIGIN},
                        {"name": "VUS", "value": str(VUS_PER_GENERATOR)},
                        {"name": "RAMP_S", "value": str(RAMP_S)},
                        {"name": "HOLD_S", "value": str(HOLD_S)},
                        {"name": "THINK_MIN_S", "value": str(THINK_MIN_S)},
                        {"name": "THINK_MAX_S", "value": str(THINK_MAX_S)},
                        {"name": "MAX_RPS", "value": str(MAX_RPS_PER_GENERATOR)},
                        {"name": "HEALTH_INTERVAL_S", "value": str(int(HEALTH_INTERVAL_S))},
                        {"name": "TICK_INTERVAL_S", "value": str(int(TICK_INTERVAL_S))},
                    ],
                    "logConfiguration": {
                        "logDriver": "awslogs",
                        "options": {
                            "awslogs-group": LOG_GROUP_NAME,
                            "awslogs-region": AWS_REGION,
                            "awslogs-stream-prefix": stream_prefix,
                        },
                    },
                }
            ],
        }

        reg_resp = aws_cli([
            "ecs", "register-task-definition",
            "--cli-input-json", json.dumps(td_payload),
        ])
        temp_td_arn = reg_resp["taskDefinition"]["taskDefinitionArn"]
        td_rev = temp_td_arn.rsplit("/", 1)[-1]
        print(f"[{utc_now_iso()}] Registered temporary task definition: {td_rev}", flush=True)

        # 2. Launch exactly 2 standalone Fargate tasks (1 per private AZ) with synchronized start
        start_epoch_ms = int((time.time() + SYNC_LEAD_S) * 1000)
        for gen in pf["generators"]:
            net_cfg = {
                "awsvpcConfiguration": {
                    "subnets": [gen["subnet_id"]],
                    "securityGroups": pf["security_groups"],
                    "assignPublicIp": "DISABLED",
                }
            }
            overrides = {
                "containerOverrides": [
                    {
                        "name": "gen",
                        "environment": [
                            {"name": "GEN_ID", "value": gen["gen_id"]},
                            {"name": "GEN_AZ", "value": gen["az"]},
                            {"name": "START_EPOCH_MS", "value": str(start_epoch_ms)},
                        ],
                    }
                ]
            }
            run_resp = aws_cli([
                "ecs", "run-task",
                "--cluster", CLUSTER_NAME,
                "--launch-type", "FARGATE",
                "--task-definition", temp_td_arn,
                "--count", "1",
                "--network-configuration", json.dumps(net_cfg),
                "--overrides", json.dumps(overrides),
                "--started-by", f"distweb-{run_id}"[:36],
            ])
            tasks = run_resp.get("tasks", [])
            if not tasks:
                raise RuntimeError(f"Failed to launch task for {gen['gen_id']}: {run_resp.get('failures')}")
            task_arn = tasks[0]["taskArn"]
            task_id = task_arn.rsplit("/", 1)[-1]
            launched_tasks.append({
                "gen_id": gen["gen_id"],
                "az": gen["az"],
                "subnet_id": gen["subnet_id"],
                "task_arn": task_arn,
                "task_id": task_id,
                "log_stream": f"{stream_prefix}/gen/{task_id}",
            })
            print(f"[{utc_now_iso()}] Launched {gen['gen_id']} in {gen['az']} (task {task_id})", flush=True)

        # 3. Poll until both tasks reach STOPPED (bounded max wall time: sync + ramp + hold + 120s)
        max_wait_s = SYNC_LEAD_S + RAMP_S + HOLD_S + 150
        t_start = time.monotonic()
        while not stop_requested and (time.monotonic() - t_start) < max_wait_s:
            desc = aws_cli([
                "ecs", "describe-tasks",
                "--cluster", CLUSTER_NAME,
                "--tasks", *[t["task_arn"] for t in launched_tasks],
            ])
            statuses = {t["taskArn"]: t.get("lastStatus", "UNKNOWN") for t in desc.get("tasks", [])}
            summary_str = ", ".join(f"{t['gen_id']}={statuses.get(t['task_arn'], '?')}" for t in launched_tasks)
            print(f"[{utc_now_iso()}] Task status: {summary_str}", flush=True)
            if all(statuses.get(t["task_arn"]) == "STOPPED" for t in launched_tasks):
                break
            time.sleep(10)

        # Give CloudWatch Logs a brief flush window
        time.sleep(5)

    finally:
        # Strict cleanup: stop any running tasks and verify STOPPED
        for t in launched_tasks:
            desc = aws_cli(
                ["ecs", "describe-tasks", "--cluster", CLUSTER_NAME, "--tasks", t["task_arn"]],
                allow_fail=True,
            )
            cur_status = "UNKNOWN"
            if desc and desc.get("tasks"):
                cur_status = desc["tasks"][0].get("lastStatus", "UNKNOWN")
            if cur_status != "STOPPED":
                aws_cli(
                    ["ecs", "stop-task", "--cluster", CLUSTER_NAME, "--task", t["task_arn"], "--reason", "distweb cleanup"],
                    allow_fail=True,
                )
        if launched_tasks:
            for _ in range(18):
                desc = aws_cli(
                    ["ecs", "describe-tasks", "--cluster", CLUSTER_NAME, "--tasks", *[t["task_arn"] for t in launched_tasks]],
                    allow_fail=True,
                )
                tasks_now = (desc or {}).get("tasks", [])
                if tasks_now and all(x.get("lastStatus") == "STOPPED" for x in tasks_now):
                    cleanup_report["tasks_stopped"] = [
                        {"gen_id": t["gen_id"], "task_id": t["task_id"], "final_status": "STOPPED"}
                        for t in launched_tasks
                    ]
                    break
                time.sleep(5)

        # Deregister ONLY our own temporary task definition
        if temp_td_arn and f"/{TEMP_TASK_FAMILY}:" in temp_td_arn:
            dereg = aws_cli(
                ["ecs", "deregister-task-definition", "--task-definition", temp_td_arn],
                allow_fail=True,
            )
            if dereg:
                cleanup_report["task_definition_deregistered"] = True
                cleanup_report["deregistered_revision"] = temp_td_arn.rsplit("/", 1)[-1]
                print(f"[{utc_now_iso()}] Deregistered temp task definition: {cleanup_report['deregistered_revision']}", flush=True)

    # 4. Collect and aggregate CloudWatch Logs into sanitized evidence
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "generators").mkdir(parents=True, exist_ok=True)

    gen_summaries: list[dict[str, Any]] = []
    all_ticks: list[dict[str, Any]] = []
    all_health: list[dict[str, Any]] = []
    all_aborts: list[dict[str, Any]] = []

    for t in launched_tasks:
        evs = fetch_stream_events(t["log_stream"])
        summary_ev = None
        for ev in evs:
            etype = ev.get("type")
            if etype == "tick_5s":
                all_ticks.append(ev)
            elif etype == "health":
                all_health.append(ev)
            elif etype == "abort":
                all_aborts.append(ev)
            elif etype == "summary":
                summary_ev = ev
        if summary_ev:
            gen_summaries.append(summary_ev)
            sanitized_gen = {k: v for k, v in summary_ev.items() if k not in ("lat_hist", "plateau_lat_hist")}
            (out_dir / "generators" / f"{t['gen_id']}.json").write_text(
                json.dumps(sanitized_gen, indent=2) + "\n", encoding="utf-8"
            )

    # Aggregate 5s timeseries by 5-second UTC bucket
    ts_buckets: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for tk in all_ticks:
        dt = datetime.fromisoformat(tk["ts_utc"].replace("Z", "+00:00"))
        b5 = int(dt.timestamp() // 5) * 5
        ts_buckets[b5].append(tk)

    timeseries_5s: list[dict[str, Any]] = []
    peak_combined_in_flight = 0
    for b5 in sorted(ts_buckets.keys()):
        rows = ts_buckets[b5]
        ts_utc = datetime.fromtimestamp(b5, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        reqs = sum(int(r.get("requests", 0)) for r in rows)
        ok_cnt = sum(int(r.get("ok", 0)) for r in rows)
        err_cnt = sum(int(r.get("errors", 0)) for r in rows)
        h429 = sum(int(r.get("http_429", 0)) for r in rows)
        in_flight_peak = sum(int(r.get("in_flight_peak_5s", 0)) for r in rows)
        if in_flight_peak > peak_combined_in_flight:
            peak_combined_in_flight = in_flight_peak
        merged_hist = merge_hists([r.get("lat_hist", {}) for r in rows])
        timeseries_5s.append({
            "ts_utc": ts_utc,
            "generators_reporting": len({r.get("gen_id") for r in rows}),
            "requests": reqs,
            "ok": ok_cnt,
            "errors": err_cnt,
            "http_429": h429,
            "combined_rps": round(reqs / 5.0, 2),
            "p50_ms": hist_percentile(merged_hist, 50),
            "p95_ms": hist_percentile(merged_hist, 95),
            "p99_ms": hist_percentile(merged_hist, 99),
            "in_flight_peak_sum": in_flight_peak,
            "active_vus_cumulative_sum": sum(int(r.get("active_vus_cumulative", 0)) for r in rows),
            "distinct_vus_in_tick_sum": sum(int(r.get("distinct_vus_in_tick", 0)) for r in rows),
        })

    # Shared plateau calculation
    shared_start_ms = max((int(g.get("plateau_start_ms", 0)) for g in gen_summaries), default=0)
    shared_end_ms = min((int(g.get("plateau_end_ms", 0)) for g in gen_summaries), default=0)
    shared_plateau_s = max(0.0, round((shared_end_ms - shared_start_ms) / 1000.0, 2)) if shared_start_ms and shared_end_ms else 0.0

    combined_hist = merge_hists([g.get("lat_hist", {}) for g in gen_summaries])
    combined_plateau_hist = merge_hists([g.get("plateau_lat_hist", {}) for g in gen_summaries])
    total_reqs = sum(int(g.get("requests_total", 0)) for g in gen_summaries)
    total_ok = sum(int(g.get("ok_total", 0)) for g in gen_summaries)
    total_errs = sum(int(g.get("errors_total", 0)) for g in gen_summaries)
    total_429 = sum(int(g.get("http_429_total", 0)) for g in gen_summaries)

    status_totals: Counter[str] = Counter()
    error_totals: Counter[str] = Counter()
    page_totals: Counter[str] = Counter()
    for g in gen_summaries:
        status_totals.update(g.get("status_counts", {}))
        error_totals.update(g.get("error_counts", {}))
        page_totals.update(g.get("page_counts", {}))

    combined_summary = {
        "run_id": run_id,
        "generated_utc": utc_now_iso(),
        "target_origin": ALLOWED_ORIGIN,
        "pages": list(PUBLIC_HTML_PAGES),
        "generators_completed": len(gen_summaries),
        "aborted": any(bool(g.get("aborted")) for g in gen_summaries) or bool(all_aborts),
        "aborts": all_aborts,
        "shared_plateau": {
            "start_utc": datetime.fromtimestamp(shared_start_ms / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z") if shared_start_ms else None,
            "end_utc": datetime.fromtimestamp(shared_end_ms / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z") if shared_end_ms else None,
            "duration_s": shared_plateau_s,
            "distinct_active_vus_shared_plateau": sum(int(g.get("distinct_active_vus_plateau", 0)) for g in gen_summaries),
            "plateau_requests": sum(int(g.get("plateau_requests", 0)) for g in gen_summaries),
            "plateau_errors": sum(int(g.get("plateau_errors", 0)) for g in gen_summaries),
            "plateau_p50_ms": hist_percentile(combined_plateau_hist, 50),
            "plateau_p95_ms": hist_percentile(combined_plateau_hist, 95),
            "plateau_p99_ms": hist_percentile(combined_plateau_hist, 99),
        },
        "overall": {
            "target_vus": VUS_PER_GENERATOR * GENERATOR_COUNT,
            "distinct_active_vus_total": sum(int(g.get("distinct_active_vus_total", 0)) for g in gen_summaries),
            "vus_with_2plus_pages": sum(int(g.get("vus_with_2plus_pages", 0)) for g in gen_summaries),
            "requests_total": total_reqs,
            "ok_total": total_ok,
            "errors_total": total_errs,
            "error_rate_pct": round((total_errs / total_reqs) * 100.0, 4) if total_reqs else 0.0,
            "http_429_total": total_429,
            "p50_ms": hist_percentile(combined_hist, 50),
            "p95_ms": hist_percentile(combined_hist, 95),
            "p99_ms": hist_percentile(combined_hist, 99),
            "peak_in_flight_combined": peak_combined_in_flight,
            "peak_in_flight_per_generator": {g["gen_id"]: g.get("peak_in_flight", 0) for g in gen_summaries},
            "peak_rps_1s_per_generator": {g["gen_id"]: g.get("peak_rps_1s", 0) for g in gen_summaries},
            "status_counts": dict(status_totals),
            "error_counts": dict(error_totals),
            "page_counts": dict(page_totals),
        },
        "health_probes": {
            "total": len(all_health),
            "ok": sum(1 for h in all_health if h.get("ok")),
            "failed": sum(1 for h in all_health if not h.get("ok")),
        },
        "cleanup": cleanup_report,
        "preflight": sanitize_preflight(pf),
    }

    (out_dir / "summary.json").write_text(json.dumps(combined_summary, indent=2) + "\n", encoding="utf-8")
    (out_dir / "timeseries_5s.json").write_text(json.dumps(timeseries_5s, indent=2) + "\n", encoding="utf-8")
    (out_dir / "health_probes.json").write_text(json.dumps(all_health, indent=2) + "\n", encoding="utf-8")

    # Also emit compact CSV for 5s timeseries
    if timeseries_5s:
        with (out_dir / "timeseries_5s.csv").open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(timeseries_5s[0].keys()))
            writer.writeheader()
            writer.writerows(timeseries_5s)

    print(f"[{utc_now_iso()}] Evidence written to {out_dir}", flush=True)
    return 1 if combined_summary["aborted"] else 0


# ---------------------------------------------------------------------------
# CLI Entrypoint
# ---------------------------------------------------------------------------
def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Bounded distributed HTTP reference test against TickFlow CloudFront via 2 private-AZ Fargate tasks."
    )
    p.add_argument(
        "--mode",
        choices=("preflight", "run"),
        default="preflight",
        help="preflight (default, read-only AWS & quota check, no writes/load) or run (requires --go).",
    )
    p.add_argument(
        "--go",
        action="store_true",
        help="Explicit authorization required to perform AWS writes and start distributed load.",
    )
    p.add_argument(
        "--out-dir",
        type=Path,
        default=EVIDENCE_DIR,
        help="Directory for sanitized evidence output (default: docs/evidence/booking-2000/web).",
    )
    return p.parse_args()


def main() -> int:
    args = parse_args()
    if args.mode == "run" and not args.go:
        print(
            "REFUSED: --mode run requires explicit --go authorization. No AWS writes or load performed.",
            file=sys.stderr,
        )
        return 2

    if args.mode == "preflight":
        pf = sanitize_preflight(run_preflight())
        args.out_dir.mkdir(parents=True, exist_ok=True)
        (args.out_dir / "preflight.json").write_text(json.dumps(pf, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(pf, indent=2))
        return 0 if (pf["quota"]["quota_ok"] and pf["cost_estimate_usd"]["budget_ok"]) else 1

    return run_distributed_test(args.out_dir)


if __name__ == "__main__":
    raise SystemExit(main())
