import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type * as ThrottlerModule from '@nestjs/throttler';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type * as RoomModule from '../src/waiting-room/waiting-room.service';
import { bookingFixture } from './booking-fixture';

const require = createRequire(import.meta.url);
const { WaitingRoomService } =
  require('../dist/waiting-room/waiting-room.service.js') as typeof RoomModule;
const { getStorageToken } =
  require('@nestjs/throttler') as typeof ThrottlerModule;

const TOTAL_USERS = 2000;
const ADMISSION_CAPACITY = 100;
const WORKER_COUNT = 4;
const PROMOTION_BATCH = 20;

const LIVE_METRICS_HOST = '127.0.0.1';
const LIVE_METRICS_PORT = 19191;
const LIVE_METRICS_PATH = '/metrics';
const LIVE_METRICS_INTERVAL_MS = 1000;

// SharedArrayBuffer Int32 indices across main thread + 4 worker threads:
// [0]=inFlight, [1]=overallPeak, [2]=stagePeak, [3]=completed, [4]=succeeded,
// [5]=failed, [6]=admittedJoinCount, [7]=waitingJoinCount
const COUNTER_SLOTS = 8;

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const EVIDENCE_DIR = path.join(REPO_ROOT, 'docs', 'evidence', 'booking-2000', 'queue');

interface StagePlan {
  name: string;
  userCount: number;
  perWorkerConcurrency: number;
  paceDelayMs: number;
}

const JOIN_STAGES: readonly StagePlan[] = [
  {
    name: 'stage-1-ramp-admission',
    userCount: 200,
    perWorkerConcurrency: 2,
    paceDelayMs: 8,
  },
  {
    name: 'stage-2-ramp-queue',
    userCount: 600,
    perWorkerConcurrency: 4,
    paceDelayMs: 5,
  },
  {
    name: 'stage-3-peak-sustained',
    userCount: 1200,
    perWorkerConcurrency: 6,
    paceDelayMs: 3,
  },
];

interface WorkerTask {
  userIndex: number;
  token: string;
}

interface WorkerRequestOutcome {
  userIndex: number;
  status: number;
  latencyMs: number;
  state: string | null;
  position: number | null;
  active: number | null;
  queued: number | null;
  hasAdmissionToken: boolean;
  left: boolean | null;
  errorCode: string | null;
}

interface WorkerRunResult {
  workerId: string;
  startedAtUtc: string;
  endedAtUtc: string;
  durationMs: number;
  requestCount: number;
  workerPeakConcurrency: number;
  outcomes: WorkerRequestOutcome[];
}

interface LatencySummary {
  count: number;
  min: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
  mean: number;
}

interface StageMetrics {
  stage: string;
  operation: 'join' | 'leave' | 'status';
  startedAtUtc: string;
  endedAtUtc: string;
  durationMs: number;
  targetRequests: number;
  workerCount: number;
  perWorkerConcurrency: number;
  maxConfiguredGlobalConcurrency: number;
  observedPeakGlobalConcurrency: number;
  paceDelayMs: number;
  completedRequests: number;
  succeededRequests: number;
  failedRequests: number;
  httpStatusCounts: Record<string, number>;
  stateCounts: Record<string, number>;
  maxReportedActive: number;
  throughputRps: number;
  latencyMs: LatencySummary;
  workers: Array<{
    workerId: string;
    requestCount: number;
    durationMs: number;
    workerPeakConcurrency: number;
    p95LatencyMs: number;
  }>;
}

interface AssertionRecord {
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

interface LocalEnvironmentInfo {
  nodeEnv: string;
  postgresTarget: string;
  redisTarget: string;
  httpOrigin: string;
}

/**
 * Self-contained worker_threads script (executed with `{ eval: true }`) so all 4
 * independent local load workers run in separate V8 isolates/event loops with their
 * own HTTP keep-alive connection pools, without requiring extra files.
 *
 * Security / Privacy: Bearer tokens are only sent in the in-memory HTTP Authorization
 * header to 127.0.0.1 and are never returned, logged, or persisted.
 */
const WORKER_SCRIPT = `
'use strict';
const http = require('node:http');
const { performance } = require('node:perf_hooks');
const { parentPort, workerData } = require('node:worker_threads');

const {
  workerId,
  host,
  port,
  method,
  expectedStatus,
  operation,
  requestPath,
  tasks,
  concurrency,
  paceDelayMs,
  globalCountersSab,
} = workerData;

const counters = new Int32Array(globalCountersSab);

function updateMax(index, candidate) {
  while (true) {
    const current = Atomics.load(counters, index);
    if (candidate <= current) return;
    if (Atomics.compareExchange(counters, index, current, candidate) === current) return;
  }
}

function sleep(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function sendOnce(agent, token) {
  return new Promise((resolve) => {
    const started = performance.now();
    const req = http.request(
      {
        host,
        port,
        method,
        path: requestPath,
        agent,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/json',
        },
        timeout: 15000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const latencyMs = performance.now() - started;
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            parsed = null;
          }
          resolve({
            status: res.statusCode ?? 0,
            latencyMs,
            state: typeof parsed?.state === 'string' ? parsed.state : null,
            position: typeof parsed?.position === 'number' ? parsed.position : null,
            active: typeof parsed?.active === 'number' ? parsed.active : null,
            queued: typeof parsed?.queued === 'number' ? parsed.queued : null,
            hasAdmissionToken:
              typeof parsed?.admissionToken === 'string' && parsed.admissionToken.length > 0,
            left: typeof parsed?.left === 'boolean' ? parsed.left : null,
            errorCode: typeof parsed?.code === 'string' ? parsed.code : null,
          });
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('HTTP_TIMEOUT'));
    });

    req.on('error', (err) => {
      resolve({
        status: 0,
        latencyMs: performance.now() - started,
        state: null,
        position: null,
        active: null,
        queued: null,
        hasAdmissionToken: false,
        left: null,
        errorCode: err && err.code ? String(err.code) : String(err?.message ?? 'NETWORK_ERROR'),
      });
    });

    req.end();
  });
}

(async () => {
  const startedAtUtc = new Date().toISOString();
  const wallStart = performance.now();
  const agent = new http.Agent({
    keepAlive: true,
    maxSockets: Math.max(1, concurrency),
    keepAliveMsecs: 1000,
  });

  const outcomes = new Array(tasks.length);
  let cursor = 0;
  let localInFlight = 0;
  let workerPeakConcurrency = 0;

  async function lane(laneIndex) {
    if (paceDelayMs > 0 && laneIndex > 0) {
      await sleep(laneIndex * Math.min(paceDelayMs, 5));
    }
    while (true) {
      const idx = cursor++;
      if (idx >= tasks.length) break;
      const task = tasks[idx];

      localInFlight += 1;
      if (localInFlight > workerPeakConcurrency) workerPeakConcurrency = localInFlight;
      const globalInFlight = Atomics.add(counters, 0, 1) + 1;
      updateMax(1, globalInFlight);
      updateMax(2, globalInFlight);

      try {
        const res = await sendOnce(agent, task.token);
        outcomes[idx] = { userIndex: task.userIndex, ...res };
        Atomics.add(counters, 3, 1);
        if (res.status === expectedStatus) {
          Atomics.add(counters, 4, 1);
        } else {
          Atomics.add(counters, 5, 1);
        }
        if (operation === 'join') {
          if (res.state === 'ADMITTED') Atomics.add(counters, 6, 1);
          else if (res.state === 'WAITING') Atomics.add(counters, 7, 1);
        }
      } finally {
        Atomics.sub(counters, 0, 1);
        localInFlight -= 1;
      }

      if (paceDelayMs > 0) {
        await sleep(paceDelayMs);
      }
    }
  }

  const laneCount = Math.min(Math.max(1, concurrency), Math.max(1, tasks.length));
  await Promise.all(Array.from({ length: laneCount }, (_, i) => lane(i)));

  agent.destroy();
  const durationMs = Number((performance.now() - wallStart).toFixed(2));
  const endedAtUtc = new Date().toISOString();

  parentPort.postMessage({
    workerId,
    startedAtUtc,
    endedAtUtc,
    durationMs,
    requestCount: tasks.length,
    workerPeakConcurrency,
    outcomes,
  });
})().catch((err) => {
  parentPort.postMessage({ fatalError: String(err?.message ?? err) });
});
`;

function postLiveMetricsBestEffort(metrics: Record<string, number>): Promise<void> {
  const sanitized: Record<string, number> = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (key.startsWith('queue_') && typeof value === 'number' && Number.isFinite(value)) {
      sanitized[key] = value;
    }
  }
  const body = JSON.stringify(sanitized);
  return new Promise((resolve) => {
    try {
      const req = http.request(
        {
          host: LIVE_METRICS_HOST,
          port: LIVE_METRICS_PORT,
          path: LIVE_METRICS_PATH,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: 500,
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve());
        },
      );
      req.on('timeout', () => {
        req.destroy();
        resolve();
      });
      req.on('error', () => resolve());
      req.end(body);
    } catch {
      resolve();
    }
  });
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return round2(sorted[idx]!);
}

function summarizeLatencies(values: readonly number[]): LatencySummary {
  if (values.length === 0) {
    return { count: 0, min: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: round2(sorted[0]!),
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: round2(sorted[sorted.length - 1]!),
    mean: round2(sum / sorted.length),
  };
}

function assertIsolatedLocalEnvironment(address: AddressInfo): LocalEnvironmentInfo {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Isolated queue simulation requires NODE_ENV=test.');
  }

  const dbUrl = new URL(process.env.DATABASE_URL ?? '');
  if (
    !['postgres:', 'postgresql:'].includes(dbUrl.protocol) ||
    !['127.0.0.1', 'localhost'].includes(dbUrl.hostname) ||
    dbUrl.port !== '55432' ||
    dbUrl.pathname !== '/tixflow_test'
  ) {
    throw new Error('Isolated queue simulation requires local test PostgreSQL (127.0.0.1:55432/tixflow_test).');
  }

  const redisUrl = new URL(process.env.REDIS_URL ?? '');
  if (
    redisUrl.protocol !== 'redis:' ||
    !['127.0.0.1', 'localhost'].includes(redisUrl.hostname)
  ) {
    throw new Error('Isolated queue simulation requires local non-TLS test Redis (127.0.0.1/localhost).');
  }

  if (address.address !== '127.0.0.1' || !Number.isInteger(address.port) || address.port <= 0) {
    throw new Error('Isolated queue simulation requires local 127.0.0.1 loopback HTTP server.');
  }

  return {
    nodeEnv: process.env.NODE_ENV,
    postgresTarget: `${dbUrl.hostname}:${dbUrl.port}${dbUrl.pathname}`,
    redisTarget: `${redisUrl.hostname}:${redisUrl.port || '6379'}`,
    httpOrigin: `http://${address.address}:${address.port}`,
  };
}

function shardTasks(tasks: readonly WorkerTask[], workerCount: number): WorkerTask[][] {
  const shards: WorkerTask[][] = Array.from({ length: workerCount }, () => []);
  for (let i = 0; i < tasks.length; i += 1) {
    shards[i % workerCount]!.push(tasks[i]!);
  }
  return shards;
}

function spawnLoadWorker(params: {
  workerId: string;
  host: string;
  port: number;
  method: 'POST' | 'GET' | 'DELETE';
  expectedStatus: number;
  operation: 'join' | 'leave' | 'status';
  requestPath: string;
  tasks: WorkerTask[];
  concurrency: number;
  paceDelayMs: number;
  globalCountersSab: SharedArrayBuffer;
}): Promise<WorkerRunResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_SCRIPT, { eval: true, workerData: params });
    let settled = false;

    worker.on('message', (msg: WorkerRunResult & { fatalError?: string }) => {
      settled = true;
      if (msg.fatalError) {
        reject(new Error(`${params.workerId}: ${msg.fatalError}`));
      } else {
        resolve(msg);
      }
    });

    worker.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    worker.on('exit', (code) => {
      if (!settled) {
        settled = true;
        reject(new Error(`${params.workerId} exited unexpectedly with code ${code}`));
      }
    });
  });
}

async function runDistributedWave(params: {
  stage: string;
  operation: 'join' | 'leave' | 'status';
  method: 'POST' | 'GET' | 'DELETE';
  expectedStatus: number;
  host: string;
  port: number;
  requestPath: string;
  tasks: readonly WorkerTask[];
  workerCount: number;
  perWorkerConcurrency: number;
  paceDelayMs: number;
  globalCountersSab: SharedArrayBuffer;
}): Promise<{ metrics: StageMetrics; outcomes: WorkerRequestOutcome[] }> {
  const counters = new Int32Array(params.globalCountersSab);
  Atomics.store(counters, 2, 0);

  const startedAtUtc = new Date().toISOString();
  const wallStart = performance.now();

  const shards = shardTasks(params.tasks, params.workerCount).filter((s) => s.length > 0);
  const workerResults = await Promise.all(
    shards.map((shard, idx) =>
      spawnLoadWorker({
        workerId: `worker-${idx + 1}`,
        host: params.host,
        port: params.port,
        method: params.method,
        expectedStatus: params.expectedStatus,
        operation: params.operation,
        requestPath: params.requestPath,
        tasks: shard,
        concurrency: params.perWorkerConcurrency,
        paceDelayMs: params.paceDelayMs,
        globalCountersSab: params.globalCountersSab,
      }),
    ),
  );

  const durationMs = round2(performance.now() - wallStart);
  const endedAtUtc = new Date().toISOString();
  const observedPeakGlobalConcurrency = Atomics.load(counters, 2);

  const outcomes = workerResults.flatMap((r) => r.outcomes);
  const latencies = outcomes.map((o) => o.latencyMs);
  const httpStatusCounts: Record<string, number> = {};
  const stateCounts: Record<string, number> = {};
  let succeededRequests = 0;
  let maxReportedActive = 0;

  for (const outcome of outcomes) {
    const statusKey = String(outcome.status);
    httpStatusCounts[statusKey] = (httpStatusCounts[statusKey] ?? 0) + 1;
    if (outcome.status === params.expectedStatus) succeededRequests += 1;
    if (outcome.state) {
      stateCounts[outcome.state] = (stateCounts[outcome.state] ?? 0) + 1;
    }
    if (typeof outcome.active === 'number' && outcome.active > maxReportedActive) {
      maxReportedActive = outcome.active;
    }
  }

  const metrics: StageMetrics = {
    stage: params.stage,
    operation: params.operation,
    startedAtUtc,
    endedAtUtc,
    durationMs,
    targetRequests: params.tasks.length,
    workerCount: shards.length,
    perWorkerConcurrency: params.perWorkerConcurrency,
    maxConfiguredGlobalConcurrency: shards.length * params.perWorkerConcurrency,
    observedPeakGlobalConcurrency,
    paceDelayMs: params.paceDelayMs,
    completedRequests: outcomes.length,
    succeededRequests,
    failedRequests: outcomes.length - succeededRequests,
    httpStatusCounts,
    stateCounts,
    maxReportedActive,
    throughputRps: durationMs > 0 ? round2((outcomes.length / durationMs) * 1000) : 0,
    latencyMs: summarizeLatencies(latencies),
    workers: workerResults.map((w) => ({
      workerId: w.workerId,
      requestCount: w.requestCount,
      durationMs: w.durationMs,
      workerPeakConcurrency: w.workerPeakConcurrency,
      p95LatencyMs: summarizeLatencies(w.outcomes.map((o) => o.latencyMs)).p95,
    })),
  };

  return { metrics, outcomes };
}

function buildMarkdownReport(summary: Record<string, unknown>, stages: readonly StageMetrics[]): string {
  const assertions = (summary.assertions as AssertionRecord[]) ?? [];
  const overall = summary.overallJoin as {
    totalUsers: number;
    admittedDistinct: number;
    waitingDistinct: number;
    observedPeakGlobalConcurrency: number;
    throughputRps: number;
    latencyMs: LatencySummary;
  };
  const promotion = summary.promotion as {
    batchSize: number;
    promotedConfirmed: number;
    leaversConfirmedNotJoined: number;
    nextWaitingUserPosition: number | null;
    redisActiveAfterPromotion: number;
    redisQueueAfterPromotion: number;
  };
  const env = summary.environment as LocalEnvironmentInfo;
  const cleanup = summary.cleanup as {
    redisKeysDeleted: boolean;
    redisKeysRemaining: number;
    fixtureClosed: boolean;
    completedAtUtc: string | null;
  };

  const stageRows = stages
    .map(
      (s) =>
        `| ${s.stage} | ${s.operation} | ${s.completedRequests} | ${s.succeededRequests}/${s.failedRequests} | ${s.observedPeakGlobalConcurrency}/${s.maxConfiguredGlobalConcurrency} | ${s.throughputRps} | ${s.latencyMs.p50} | ${s.latencyMs.p95} | ${s.latencyMs.p99} | ${s.latencyMs.max} |`,
    )
    .join('\n');

  const assertionRows = assertions
    .map((a) => `| ${a.passed ? 'PASS' : 'FAIL'} | ${a.name} | ${a.expected} | ${a.actual} |`)
    .join('\n');

  return `# Waiting Room 2,000-User Isolated Queue Simulation Evidence

- **Generated (UTC):** ${String(summary.generatedAtUtc)}
- **Suite Started (UTC):** ${String(summary.startedAtUtc)}
- **Suite Completed (UTC):** ${String(summary.completedAtUtc)}
- **Result:** ${assertions.every((a) => a.passed) ? 'PASS' : 'FAIL'}

## Topology & Isolation Disclosure

- **Execution Topology:** ${WORKER_COUNT} independent local Node.js \`worker_threads\` (\`worker-1\`..\`worker-4\`), each with its own V8 isolate, event loop, and HTTP keep-alive connection pool, driving real HTTP requests against the single local NestJS test server started by \`bookingFixture(2000)\` on \`${env.httpOrigin}\`.
- **Backing Datastores:** Isolated local test PostgreSQL (\`${env.postgresTarget}\`) and isolated local test Redis (\`${env.redisTarget}\`), with 2,000 independent customer users and 2,000 distinct persisted \`UserSession\` records + Bearer JWTs.
- **Throttler Override Disclosure:** Test-only in-process Nest \`ThrottlerStorage.increment\` override was applied **strictly inside this local \`NODE_ENV=test\` fixture** (guarded against non-local PostgreSQL, non-local Redis, and non-loopback HTTP) because all 4 local workers share loopback \`127.0.0.1\`. No \`X-Forwarded-For\` or IP spoofing tricks were used, no deployed/production HTTP rate limits were altered, and zero AWS/production calls were made.
- **Privacy & Secrets:** Zero JWTs, emails, credentials, or PII are logged or saved in this evidence directory.

## Overall Join Metrics (2,000 Independent Users, Capacity 100)

| Metric | Value |
| --- | --- |
| Total Independent Users | ${overall.totalUsers} |
| Distinct ADMITTED | ${overall.admittedDistinct} |
| Distinct WAITING | ${overall.waitingDistinct} |
| Observed Peak Global Concurrency | ${overall.observedPeakGlobalConcurrency} |
| Overall Join Throughput (req/s) | ${overall.throughputRps} |
| Join Latency p50 / p95 / p99 / max (ms) | ${overall.latencyMs.p50} / ${overall.latencyMs.p95} / ${overall.latencyMs.p99} / ${overall.latencyMs.max} |

## Stage Breakdown

| Stage | Op | Completed | Ok/Fail | Peak/Max Concurrency | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${stageRows}

## Queue Promotion Verification

- **Leaves Dispatched:** ${promotion.batchSize} admitted users
- **FIFO Promoted Confirmed (\`ADMITTED\` + token):** ${promotion.promotedConfirmed}/${promotion.batchSize}
- **Leavers Confirmed (\`NOT_JOINED\`):** ${promotion.leaversConfirmedNotJoined}/${promotion.batchSize}
- **21st Waiting User New Position:** ${promotion.nextWaitingUserPosition}
- **Post-Promotion Redis Active / Queue:** ${promotion.redisActiveAfterPromotion} / ${promotion.redisQueueAfterPromotion}

## Assertions

| Status | Assertion | Expected | Actual |
| --- | --- | --- | --- |
${assertionRows}

## Cleanup

- **Event Redis Keys Deleted:** ${cleanup.redisKeysDeleted} (remaining keys: ${cleanup.redisKeysRemaining})
- **Fixture DB & App Closed:** ${cleanup.fixtureClosed}
- **Cleanup Completed (UTC):** ${cleanup.completedAtUtc ?? 'pending'}
`;
}

describe.skipIf(process.env.TIXFLOW_PERF !== '1')(
  'Isolated 2000-user distributed waiting-room queue simulation',
  () => {
  let f: Awaited<ReturnType<typeof bookingFixture>>;
  let room: RoomModule.WaitingRoomService;
  let envInfo: LocalEnvironmentInfo;
  let serverAddress: AddressInfo;
  let throttlerStorage: ThrottlerStorage | null = null;
  let originalThrottlerIncrement: ThrottlerStorage['increment'] | null = null;
  let throttlerInterceptedCalls = 0;

  const createdEventIds: string[] = [];
  let latestSummary: Record<string, unknown> | null = null;
  let latestStages: StageMetrics[] = [];

  beforeAll(async () => {
    f = await bookingFixture(TOTAL_USERS);
    room = f.app.get(WaitingRoomService);

    const addr = f.app.getHttpServer().address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Expected TCP AddressInfo for local test HTTP server.');
    }
    serverAddress = addr;
    envInfo = assertIsolatedLocalEnvironment(serverAddress);

    // Test-only in-process Nest throttler override guarded strictly to local isolated fixture.
    throttlerStorage = f.app.get<ThrottlerStorage>(getStorageToken());
    originalThrottlerIncrement = throttlerStorage.increment.bind(throttlerStorage);
    throttlerStorage.increment = async (_key, ttl) => {
      throttlerInterceptedCalls += 1;
      return {
        totalHits: 1,
        timeToExpire: ttl,
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    };
  }, 120_000);

  afterAll(async () => {
    let redisKeysRemaining = -1;
    let fixtureClosed = false;

    try {
      if (throttlerStorage && originalThrottlerIncrement) {
        throttlerStorage.increment = originalThrottlerIncrement;
      }
      if (room) {
        for (const eventId of createdEventIds) {
          const keys = room.keys(eventId);
          await room.redis.del(...keys);
          redisKeysRemaining = await room.redis.exists(...keys);
        }
      }
    } finally {
      if (f) {
        await f.close();
        fixtureClosed = true;
      }
      if (latestSummary) {
        const cleanupRecord = {
          redisKeysDeleted: redisKeysRemaining === 0,
          redisKeysRemaining,
          fixtureClosed,
          completedAtUtc: new Date().toISOString(),
        };
        latestSummary.cleanup = cleanupRecord;
        latestSummary.generatedAtUtc = new Date().toISOString();
        await mkdir(EVIDENCE_DIR, { recursive: true });
        await writeFile(
          path.join(EVIDENCE_DIR, 'summary.json'),
          `${JSON.stringify(latestSummary, null, 2)}\n`,
          'utf8',
        );
        await writeFile(
          path.join(EVIDENCE_DIR, 'report.md'),
          buildMarkdownReport(latestSummary, latestStages),
          'utf8',
        );
      }
    }
  }, 120_000);

  it(
    'admits exactly 100 of 2000 independent users across 4 local workers, enforces limit, promotes FIFO, and saves UTC evidence',
    async () => {
      const suiteStartedAtUtc = new Date().toISOString();
      const suiteWallStart = performance.now();

      const event = await f.event(4);
      createdEventIds.push(event.id);
      await f.db.event.update({
        where: { id: event.id },
        data: { waitingRoomEnabled: true, waitingRoomCapacity: ADMISSION_CAPACITY },
      });

      const userIdToIndex = new Map<string, number>();
      for (let i = 0; i < TOTAL_USERS; i += 1) {
        userIdToIndex.set(f.ids[i]!, i);
      }

      // SharedArrayBuffer layout (COUNTER_SLOTS = 8 Int32 slots)
      const globalCountersSab = new SharedArrayBuffer(COUNTER_SLOTS * Int32Array.BYTES_PER_ELEMENT);
      const counters = new Int32Array(globalCountersSab);

      const liveState: Record<string, number> = {
        queue_stage_index: 0,
        queue_target_users: TOTAL_USERS,
        queue_admission_capacity: ADMISSION_CAPACITY,
        queue_worker_count: WORKER_COUNT,
        queue_redis_active: 0,
        queue_redis_queue: 0,
        queue_db_sessions_total: 0,
        queue_db_sessions_admitted: 0,
        queue_promoted_count: 0,
        queue_leavers_not_joined_count: 0,
        queue_join_p50_ms: 0,
        queue_join_p95_ms: 0,
        queue_join_p99_ms: 0,
        queue_join_max_ms: 0,
        queue_join_rps: 0,
        queue_assertions_passed: 0,
        queue_assertions_total: 0,
        queue_cleanup_redis_remaining: -1,
      };

      const buildLiveSnapshot = (overrides: Record<string, number> = {}): Record<string, number> => ({
        ...liveState,
        queue_in_flight: Atomics.load(counters, 0),
        queue_peak_concurrency: Atomics.load(counters, 1),
        queue_stage_peak_concurrency: Atomics.load(counters, 2),
        queue_completed_requests: Atomics.load(counters, 3),
        queue_succeeded_requests: Atomics.load(counters, 4),
        queue_failed_requests: Atomics.load(counters, 5),
        queue_admitted_count: Atomics.load(counters, 6),
        queue_waiting_count: Atomics.load(counters, 7),
        queue_timestamp_ms: Date.now(),
        ...overrides,
      });

      const emitLiveMetrics = (overrides?: Record<string, number>) =>
        postLiveMetricsBestEffort(buildLiveSnapshot(overrides));

      const metricsTimer = setInterval(() => {
        void emitLiveMetrics();
      }, LIVE_METRICS_INTERVAL_MS);
      metricsTimer.unref();

      const joinPath = `/api/v1/events/${event.id}/waiting-room/join`;
      const roomPath = `/api/v1/events/${event.id}/waiting-room`;

      const stages: StageMetrics[] = [];
      const allJoinOutcomes: WorkerRequestOutcome[] = [];
      let userCursor = 0;

      try {
        await emitLiveMetrics();

        const joinWallStart = performance.now();
        for (let stageIdx = 0; stageIdx < JOIN_STAGES.length; stageIdx += 1) {
          const plan = JOIN_STAGES[stageIdx]!;
          liveState.queue_stage_index = stageIdx + 1;
          await emitLiveMetrics();

          const slice: WorkerTask[] = [];
          for (let i = 0; i < plan.userCount; i += 1) {
            const userIndex = userCursor++;
            slice.push({ userIndex, token: f.tokens[userIndex]! });
          }

          const { metrics, outcomes } = await runDistributedWave({
            stage: plan.name,
            operation: 'join',
            method: 'POST',
            expectedStatus: 201,
            host: serverAddress.address,
            port: serverAddress.port,
            requestPath: joinPath,
            tasks: slice,
            workerCount: WORKER_COUNT,
            perWorkerConcurrency: plan.perWorkerConcurrency,
            paceDelayMs: plan.paceDelayMs,
            globalCountersSab,
          });

          stages.push(metrics);
          allJoinOutcomes.push(...outcomes);

          // Invariant after every stage: Redis active set never exceeds admission capacity.
          const stageRedisActive = await room.redis.zcard(room.keys(event.id)[1]!);
          const stageRedisQueue = await room.redis.zcard(room.keys(event.id)[0]!);
          liveState.queue_redis_active = stageRedisActive;
          liveState.queue_redis_queue = stageRedisQueue;
          liveState.queue_join_p50_ms = metrics.latencyMs.p50;
          liveState.queue_join_p95_ms = metrics.latencyMs.p95;
          liveState.queue_join_p99_ms = metrics.latencyMs.p99;
          liveState.queue_join_max_ms = metrics.latencyMs.max;
          liveState.queue_join_rps = metrics.throughputRps;
          await emitLiveMetrics();
          expect(stageRedisActive).toBeLessThanOrEqual(ADMISSION_CAPACITY);
        }
        const joinWallDurationMs = round2(performance.now() - joinWallStart);

        const admittedUsers = new Set<number>();
        const waitingUsers = new Set<number>();
        let admittedWithToken = 0;
        let waitingWithoutToken = 0;
        let maxReportedActiveAcrossJoin = 0;

        for (const outcome of allJoinOutcomes) {
          if (outcome.state === 'ADMITTED') {
            admittedUsers.add(outcome.userIndex);
            if (outcome.hasAdmissionToken) admittedWithToken += 1;
          } else if (outcome.state === 'WAITING') {
            waitingUsers.add(outcome.userIndex);
            if (!outcome.hasAdmissionToken) waitingWithoutToken += 1;
          }
          if (typeof outcome.active === 'number' && outcome.active > maxReportedActiveAcrossJoin) {
            maxReportedActiveAcrossJoin = outcome.active;
          }
        }

        const overlapCount = [...admittedUsers].filter((u) => waitingUsers.has(u)).length;
        const keys = room.keys(event.id);
        const redisActiveAfterJoin = await room.redis.zcard(keys[1]!);
        const redisQueueAfterJoin = await room.redis.zcard(keys[0]!);
        const dbTotalSessionsAfterJoin = await f.db.waitingRoomSession.count({
          where: { eventId: event.id },
        });
        const dbAdmittedSessionsAfterJoin = await f.db.waitingRoomSession.count({
          where: { eventId: event.id, admittedAt: { not: null } },
        });

        liveState.queue_redis_active = redisActiveAfterJoin;
        liveState.queue_redis_queue = redisQueueAfterJoin;
        liveState.queue_db_sessions_total = dbTotalSessionsAfterJoin;
        liveState.queue_db_sessions_admitted = dbAdmittedSessionsAfterJoin;

        // Capture exact FIFO queue front BEFORE releasing active leases for promotion verification.
        const frontOfQueueUserIds = await room.redis.zrange(keys[0]!, 0, PROMOTION_BATCH);
        const expectedPromotedIndices = frontOfQueueUserIds
          .slice(0, PROMOTION_BATCH)
          .map((uid) => userIdToIndex.get(uid)!)
          .filter((idx) => typeof idx === 'number');
        const expectedNextWaitingIndex = userIdToIndex.get(frontOfQueueUserIds[PROMOTION_BATCH]!)!;

        // Stage 4: Release PROMOTION_BATCH admitted users concurrently across 4 workers.
        liveState.queue_stage_index = 4;
        await emitLiveMetrics();
        const leavingAdmittedIndices = [...admittedUsers].slice(0, PROMOTION_BATCH);
        const leaveWave = await runDistributedWave({
          stage: 'stage-4-promotion-leave',
          operation: 'leave',
          method: 'DELETE',
          expectedStatus: 200,
          host: serverAddress.address,
          port: serverAddress.port,
          requestPath: roomPath,
          tasks: leavingAdmittedIndices.map((userIndex) => ({
            userIndex,
            token: f.tokens[userIndex]!,
          })),
          workerCount: WORKER_COUNT,
          perWorkerConcurrency: 2,
          paceDelayMs: 5,
          globalCountersSab,
        });
        stages.push(leaveWave.metrics);

        const redisActiveAfterPromotion = await room.redis.zcard(keys[1]!);
        const redisQueueAfterPromotion = await room.redis.zcard(keys[0]!);
        liveState.queue_redis_active = redisActiveAfterPromotion;
        liveState.queue_redis_queue = redisQueueAfterPromotion;

        // Stage 5: Verify FIFO promotion, leaver eviction, and 21st queue shift via real HTTP GET.
        liveState.queue_stage_index = 5;
        await emitLiveMetrics();
        const verifyIndices = [
          ...expectedPromotedIndices,
          ...leavingAdmittedIndices,
          expectedNextWaitingIndex,
        ];
        const verifyWave = await runDistributedWave({
          stage: 'stage-5-promotion-verify',
          operation: 'status',
          method: 'GET',
          expectedStatus: 200,
          host: serverAddress.address,
          port: serverAddress.port,
          requestPath: roomPath,
          tasks: verifyIndices.map((userIndex) => ({
            userIndex,
            token: f.tokens[userIndex]!,
          })),
          workerCount: WORKER_COUNT,
          perWorkerConcurrency: 3,
          paceDelayMs: 3,
          globalCountersSab,
        });
        stages.push(verifyWave.metrics);

        const verifyByUser = new Map<number, WorkerRequestOutcome>(
          verifyWave.outcomes.map((o) => [o.userIndex, o]),
        );
        const promotedConfirmed = expectedPromotedIndices.filter((idx) => {
          const res = verifyByUser.get(idx);
          return res?.status === 200 && res.state === 'ADMITTED' && res.hasAdmissionToken;
        }).length;
        const leaversConfirmedNotJoined = leavingAdmittedIndices.filter((idx) => {
          const res = verifyByUser.get(idx);
          return res?.status === 200 && res.state === 'NOT_JOINED' && !res.hasAdmissionToken;
        }).length;
        const nextWaitingOutcome = verifyByUser.get(expectedNextWaitingIndex);
        const redisActiveAfterVerify = await room.redis.zcard(keys[1]!);

        // Explicit Redis cleanup check before fixture close in afterAll.
        await room.redis.del(...keys);
        const redisKeysRemaining = await room.redis.exists(...keys);

        const overallPeakGlobalConcurrency = Atomics.load(counters, 1);
        const maxConfiguredGlobalConcurrency = Math.max(
          ...stages.map((s) => s.maxConfiguredGlobalConcurrency),
        );
        const joinLatencies = allJoinOutcomes.map((o) => o.latencyMs);
        const joinLatencySummary = summarizeLatencies(joinLatencies);
        const joinThroughputRps =
          joinWallDurationMs > 0 ? round2((TOTAL_USERS / joinWallDurationMs) * 1000) : 0;
        const joinFailedCount = allJoinOutcomes.filter((o) => o.status !== 201).length;
        const leaveSucceededCount = leaveWave.outcomes.filter(
          (o) => o.status === 200 && o.left === true,
        ).length;

        const assertions: AssertionRecord[] = [
          {
            name: 'all_2000_join_requests_succeeded_http_201',
            passed: allJoinOutcomes.length === TOTAL_USERS && joinFailedCount === 0,
            expected: `${TOTAL_USERS} HTTP 201, 0 failed`,
            actual: `${allJoinOutcomes.length - joinFailedCount} HTTP 201, ${joinFailedCount} failed`,
          },
          {
            name: 'distinct_admitted_equals_capacity_100',
            passed:
              admittedUsers.size === ADMISSION_CAPACITY &&
              admittedWithToken === ADMISSION_CAPACITY,
            expected: `${ADMISSION_CAPACITY} distinct ADMITTED with token`,
            actual: `${admittedUsers.size} distinct ADMITTED (${admittedWithToken} with token)`,
          },
          {
            name: 'distinct_waiting_equals_1900',
            passed:
              waitingUsers.size === TOTAL_USERS - ADMISSION_CAPACITY &&
              waitingWithoutToken === TOTAL_USERS - ADMISSION_CAPACITY &&
              overlapCount === 0,
            expected: `${TOTAL_USERS - ADMISSION_CAPACITY} distinct WAITING, 0 overlap`,
            actual: `${waitingUsers.size} distinct WAITING (${waitingWithoutToken} without token), ${overlapCount} overlap`,
          },
          {
            name: 'admission_limit_never_exceeded',
            passed:
              maxReportedActiveAcrossJoin <= ADMISSION_CAPACITY &&
              redisActiveAfterJoin === ADMISSION_CAPACITY &&
              redisQueueAfterJoin === TOTAL_USERS - ADMISSION_CAPACITY,
            expected: `active <= ${ADMISSION_CAPACITY}, Redis active=${ADMISSION_CAPACITY}, queue=${TOTAL_USERS - ADMISSION_CAPACITY}`,
            actual: `maxReportedActive=${maxReportedActiveAcrossJoin}, Redis active=${redisActiveAfterJoin}, queue=${redisQueueAfterJoin}`,
          },
          {
            name: 'postgres_sessions_match_2000_total_and_100_admitted',
            passed:
              dbTotalSessionsAfterJoin === TOTAL_USERS &&
              dbAdmittedSessionsAfterJoin === ADMISSION_CAPACITY,
            expected: `total=${TOTAL_USERS}, admitted=${ADMISSION_CAPACITY}`,
            actual: `total=${dbTotalSessionsAfterJoin}, admitted=${dbAdmittedSessionsAfterJoin}`,
          },
          {
            name: 'bounded_concurrency_enforced_across_4_workers',
            passed:
              overallPeakGlobalConcurrency > 0 &&
              overallPeakGlobalConcurrency <= maxConfiguredGlobalConcurrency,
            expected: `1..${maxConfiguredGlobalConcurrency}`,
            actual: String(overallPeakGlobalConcurrency),
          },
          {
            name: 'fifo_queue_promotion_verified',
            passed:
              leaveSucceededCount === PROMOTION_BATCH &&
              promotedConfirmed === PROMOTION_BATCH &&
              leaversConfirmedNotJoined === PROMOTION_BATCH &&
              nextWaitingOutcome?.state === 'WAITING' &&
              nextWaitingOutcome?.position === 1 &&
              redisActiveAfterPromotion === ADMISSION_CAPACITY &&
              redisActiveAfterVerify === ADMISSION_CAPACITY &&
              redisQueueAfterPromotion === TOTAL_USERS - ADMISSION_CAPACITY - PROMOTION_BATCH,
            expected: `leaves=${PROMOTION_BATCH}, promoted=${PROMOTION_BATCH}, notJoined=${PROMOTION_BATCH}, nextPos=1, active=${ADMISSION_CAPACITY}, queue=${TOTAL_USERS - ADMISSION_CAPACITY - PROMOTION_BATCH}`,
            actual: `leaves=${leaveSucceededCount}, promoted=${promotedConfirmed}, notJoined=${leaversConfirmedNotJoined}, nextPos=${nextWaitingOutcome?.position ?? null}, active=${redisActiveAfterPromotion}/${redisActiveAfterVerify}, queue=${redisQueueAfterPromotion}`,
          },
          {
            name: 'redis_event_keys_cleaned_up',
            passed: redisKeysRemaining === 0,
            expected: '0 remaining Redis keys',
            actual: `${redisKeysRemaining} remaining Redis keys`,
          },
        ];

        liveState.queue_stage_index = 6;
        liveState.queue_promoted_count = promotedConfirmed;
        liveState.queue_leavers_not_joined_count = leaversConfirmedNotJoined;
        liveState.queue_join_p50_ms = joinLatencySummary.p50;
        liveState.queue_join_p95_ms = joinLatencySummary.p95;
        liveState.queue_join_p99_ms = joinLatencySummary.p99;
        liveState.queue_join_max_ms = joinLatencySummary.max;
        liveState.queue_join_rps = joinThroughputRps;
        liveState.queue_assertions_passed = assertions.filter((a) => a.passed).length;
        liveState.queue_assertions_total = assertions.length;
        liveState.queue_cleanup_redis_remaining = redisKeysRemaining;
        await emitLiveMetrics({
          queue_admitted_count: admittedUsers.size,
          queue_waiting_count: waitingUsers.size,
          queue_peak_concurrency: overallPeakGlobalConcurrency,
        });

        const completedAtUtc = new Date().toISOString();
        const summary: Record<string, unknown> = {
          schemaVersion: '1.0.0',
          testFile: 'apps/api/test/queue-load.integration.test.ts',
          startedAtUtc: suiteStartedAtUtc,
          completedAtUtc,
          generatedAtUtc: completedAtUtc,
          totalDurationMs: round2(performance.now() - suiteWallStart),
          environment: envInfo,
          topology: {
            mode: 'local_distributed_worker_threads',
            workerCount: WORKER_COUNT,
            isolation:
              '4 independent Node.js worker_threads with separate V8 isolates and HTTP keep-alive agents',
            targetServer: 'single local NestJS test instance via bookingFixture(2000) on 127.0.0.1',
            distinctUsers: TOTAL_USERS,
            distinctDbSessions: TOTAL_USERS,
            admissionCapacity: ADMISSION_CAPACITY,
            ipSpoofingUsed: false,
            productionOrAwsCalls: false,
          },
          throttlerOverride: {
            applied: true,
            scope:
              'in-process Nest ThrottlerStorage.increment override inside local NODE_ENV=test fixture only',
            guardedBy: [
              'NODE_ENV === "test"',
              'DATABASE_URL === 127.0.0.1|localhost:55432/tixflow_test',
              'REDIS_URL === redis://127.0.0.1|localhost',
              'HTTP server bound to 127.0.0.1 loopback',
            ],
            reason:
              'All 4 local worker threads originate from loopback 127.0.0.1; WaitingRoomController limits 240 req/60s per IP without IP spoofing.',
            interceptedCalls: throttlerInterceptedCalls,
            restoredInAfterAll: true,
            productionLimitsModified: false,
          },
          overallJoin: {
            totalUsers: TOTAL_USERS,
            admissionCapacity: ADMISSION_CAPACITY,
            durationMs: joinWallDurationMs,
            throughputRps: joinThroughputRps,
            admittedDistinct: admittedUsers.size,
            waitingDistinct: waitingUsers.size,
            admittedWithToken,
            waitingWithoutToken,
            overlapCount,
            failedCount: joinFailedCount,
            maxReportedActive: maxReportedActiveAcrossJoin,
            redisActiveAfterJoin,
            redisQueueAfterJoin,
            dbTotalSessionsAfterJoin,
            dbAdmittedSessionsAfterJoin,
            observedPeakGlobalConcurrency: overallPeakGlobalConcurrency,
            maxConfiguredGlobalConcurrency,
            latencyMs: joinLatencySummary,
          },
          promotion: {
            batchSize: PROMOTION_BATCH,
            leavesSucceeded: leaveSucceededCount,
            promotedConfirmed,
            leaversConfirmedNotJoined,
            nextWaitingUserState: nextWaitingOutcome?.state ?? null,
            nextWaitingUserPosition: nextWaitingOutcome?.position ?? null,
            redisActiveAfterPromotion,
            redisQueueAfterPromotion,
            redisActiveAfterVerify,
          },
          assertions,
          cleanup: {
            redisKeysDeleted: redisKeysRemaining === 0,
            redisKeysRemaining,
            fixtureClosed: false,
            completedAtUtc: null,
          },
        };

        latestSummary = summary;
        latestStages = stages;

        await mkdir(EVIDENCE_DIR, { recursive: true });
        await writeFile(
          path.join(EVIDENCE_DIR, 'stages.json'),
          `${JSON.stringify({ generatedAtUtc: completedAtUtc, stages }, null, 2)}\n`,
          'utf8',
        );
        await writeFile(
          path.join(EVIDENCE_DIR, 'summary.json'),
          `${JSON.stringify(summary, null, 2)}\n`,
          'utf8',
        );
        await writeFile(
          path.join(EVIDENCE_DIR, 'report.md'),
          buildMarkdownReport(summary, stages),
          'utf8',
        );

        for (const assertion of assertions) {
          expect(
            assertion.passed,
            `${assertion.name}: expected ${assertion.expected}, got ${assertion.actual}`,
          ).toBe(true);
        }
      } finally {
        clearInterval(metricsTimer);
      }
    },
    180_000,
  );
});
