import { fork, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bookingFixture } from './booking-fixture';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const EVIDENCE_DIR = path.join(REPO_ROOT, 'docs', 'evidence', 'booking-2000', 'room');
const WORKER_PATH = path.join(__dirname, 'room-load-worker.cjs');

const WORKER_COUNT = 4;
const SESSIONS_PER_WORKER = 500;
const TOTAL_TARGET_SESSIONS = WORKER_COUNT * SESSIONS_PER_WORKER;
const TOTAL_RAMP_RATE_PER_SEC = 32; // Within 20-40/s total (8/s per worker)
const PER_WORKER_RAMP_RATE_PER_SEC = TOTAL_RAMP_RATE_PER_SEC / WORKER_COUNT;
const SAMPLE_INTERVAL_MS = 5_000;
const LIVE_METRICS_INTERVAL_MS = 1_000;
const LIVE_METRICS_URL = 'http://127.0.0.1:19191/metrics';
const LIVE_METRICS_TIMEOUT_MS = 1_000;
const CONNECT_TIMEOUT_MS = 15_000;
const JOIN_TIMEOUT_MS = 15_000;
const BROADCAST_TIMEOUT_MS = 20_000;
const HEALTH_TIMEOUT_MS = 5_000;
const ALLOWED_ORIGIN = 'http://localhost:3000';

interface StageDef {
  name: string;
  target: number;
  holdSec: number;
}

const STAGES: readonly StageDef[] = [
  { name: 'S1_500', target: 500, holdSec: 10 },
  { name: 'S2_1000', target: 1000, holdSec: 10 },
  { name: 'S3_1500', target: 1500, holdSec: 10 },
  { name: 'S4_2000', target: 2000, holdSec: 60 },
];

interface WorkerSnapshotData {
  attempted: number;
  connectedActive: number;
  joinedActive: number;
  peakConnected: number;
  peakJoined: number;
  connectErrors: number;
  joinErrors: number;
  authFailures: number;
  unexpectedDisconnects: number;
  windowConnectLatencies: number[];
  windowJoinLatencies: number[];
  errorReasons: Record<string, number>;
  disconnectReasons: Record<string, number>;
  rssMb: number;
  heapUsedMb: number;
  openFds: number;
}

interface WorkerStageEndData {
  newAttempted: number;
  peakConnected: number;
  peakJoined: number;
  endConnected: number;
  endJoined: number;
  stageConnectErrors: number;
  stageJoinErrors: number;
  stageUnexpectedDisconnects: number;
  connectLatencies: number[];
  joinLatencies: number[];
}

interface WorkerBroadcastData {
  expectedMembers: number;
  primaryMembers: number;
  inventoryMembers: number;
  totalPrimaryEvents: number;
  totalInventoryEvents: number;
  mismatchedPayloads: number;
  leakedForbidden: boolean;
  primaryReceivedAtMs: number[];
}

interface WorkerTeardownData {
  remainingConnected: number;
  remainingJoined: number;
  openFds: number;
  attempted: number;
  peakConnected: number;
  peakJoined: number;
  connectErrors: number;
  joinErrors: number;
  authFailures: number;
  unexpectedDisconnects: number;
  allConnectLatencies: number[];
  allJoinLatencies: number[];
  errorReasons: Record<string, number>;
  disconnectReasons: Record<string, number>;
}

interface WorkerMessage {
  type: string;
  requestId?: string;
  workerId?: number;
  pid?: number;
  data?: unknown;
}

interface HealthProbeResult {
  ok: boolean;
  status: string;
  httpStatus: number;
  latencyMs: number;
  postgres: string;
  redis: string;
}

interface MetricsProbeResult {
  ok: boolean;
  socketConnections: number | null;
  redisAdapterEnabled: boolean | null;
  validHeldSeats: number | null;
}

interface TimeseriesRow {
  utc_ts: string;
  elapsed_s: number;
  stage_name: string;
  stage_target: number;
  phase: 'ramp' | 'hold' | 'broadcast' | 'teardown';
  attempted: number;
  connected_active: number;
  joined_active: number;
  connect_errors: number;
  join_errors: number;
  auth_failures: number;
  disconnects_unexpected: number;
  failure_rate_pct: number;
  connect_p50_ms: number | null;
  connect_p95_ms: number | null;
  join_ack_p50_ms: number | null;
  join_ack_p95_ms: number | null;
  health_status: string;
  health_http_status: number;
  health_ms: number;
  postgres: string;
  redis: string;
  server_socket_connections: number | null;
  valid_held_seats: number | null;
  api_rss_mb: number;
  api_heap_used_mb: number;
  api_open_fds: number;
  workers_rss_mb: number;
  workers_open_fds: number;
}

interface StageSummary {
  stage_name: string;
  target_sockets: number;
  hold_sec: number;
  start_utc: string;
  end_utc: string;
  new_sockets_attempted: number;
  peak_connected: number;
  peak_joined: number;
  end_connected: number;
  end_joined: number;
  stage_connect_errors: number;
  stage_join_errors: number;
  stage_unexpected_disconnects: number;
  stage_failure_rate_pct: number;
  cumulative_failure_rate_pct: number;
  connect_p50_ms: number | null;
  connect_p95_ms: number | null;
  connect_max_ms: number | null;
  join_ack_p50_ms: number | null;
  join_ack_p95_ms: number | null;
  join_ack_max_ms: number | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function utcNow(): string {
  return new Date().toISOString();
}

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx]!.toFixed(2));
}

function maxVal(values: number[]): number | null {
  if (!values.length) return null;
  let max = values[0]!;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i]! > max) max = values[i]!;
  }
  return Number(max.toFixed(2));
}

function mergeCounts(maps: Record<string, number>[]): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const map of maps) {
    for (const [k, v] of Object.entries(map)) {
      merged[k] = (merged[k] ?? 0) + v;
    }
  }
  return merged;
}

function countOpenFds(): number {
  try {
    return fs.readdirSync('/proc/self/fd').length;
  } catch {
    return -1;
  }
}

function readFdLimits(): { soft: number | null; hard: number | null } {
  try {
    const content = fs.readFileSync('/proc/self/limits', 'utf8');
    const line = content.split('\n').find((l) => l.startsWith('Max open files'));
    if (!line) return { soft: null, hard: null };
    const parts = line.replace('Max open files', '').trim().split(/\s+/);
    return {
      soft: parts[0] === 'unlimited' ? null : Number(parts[0]),
      hard: parts[1] === 'unlimited' ? null : Number(parts[1]),
    };
  } catch {
    return { soft: null, hard: null };
  }
}

function getMemoryMb(): { rssMb: number; heapUsedMb: number } {
  const m = process.memoryUsage();
  return {
    rssMb: Number((m.rss / (1024 * 1024)).toFixed(1)),
    heapUsedMb: Number((m.heapUsed / (1024 * 1024)).toFixed(1)),
  };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv<T extends object>(headers: (keyof T)[], rows: T[]): string {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvCell(row[h])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

async function postLiveRoomMetrics(metrics: Record<string, number | null | undefined>): Promise<void> {
  const payload: Record<string, number> = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (key.startsWith('room_') && typeof value === 'number' && Number.isFinite(value)) {
      payload[key] = value;
    }
  }
  if (Object.keys(payload).length === 0) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_METRICS_TIMEOUT_MS);
  try {
    await fetch(LIVE_METRICS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    /* Best-effort local metrics push: never fail or block the load test. */
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; latencyMs: number; body: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Number((performance.now() - start).toFixed(2));
    const text = await res.text();
    let body: Record<string, unknown> | null = null;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    return { ok: res.ok, status: res.status, latencyMs, body };
  } catch {
    return {
      ok: false,
      status: 0,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      body: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeHealth(baseUrl: string): Promise<HealthProbeResult> {
  const res = await fetchJsonWithTimeout(`${baseUrl}/api/v1/health`, HEALTH_TIMEOUT_MS);
  const deps =
    res.body && typeof res.body.dependencies === 'object' && res.body.dependencies !== null
      ? (res.body.dependencies as Record<string, unknown>)
      : {};
  const status = typeof res.body?.status === 'string' ? res.body.status : 'error';
  const postgres = typeof deps.postgres === 'string' ? deps.postgres : 'unknown';
  const redis = typeof deps.redis === 'string' ? deps.redis : 'unknown';
  return {
    ok: res.status === 200 && status === 'ok' && postgres === 'up' && redis === 'up',
    status,
    httpStatus: res.status,
    latencyMs: res.latencyMs,
    postgres,
    redis,
  };
}

async function probeMetrics(baseUrl: string): Promise<MetricsProbeResult> {
  const res = await fetchJsonWithTimeout(`${baseUrl}/api/v1/metrics`, HEALTH_TIMEOUT_MS);
  if (!res.ok || !res.body) {
    return {
      ok: false,
      socketConnections: null,
      redisAdapterEnabled: null,
      validHeldSeats: null,
    };
  }
  return {
    ok: true,
    socketConnections:
      typeof res.body.socketConnections === 'number' ? res.body.socketConnections : null,
    redisAdapterEnabled:
      typeof res.body.redisAdapterEnabled === 'boolean' ? res.body.redisAdapterEnabled : null,
    validHeldSeats: typeof res.body.validHeldSeats === 'number' ? res.body.validHeldSeats : null,
  };
}

class LoadWorkerClient {
  readonly workerId: number;
  readonly child: ChildProcess;
  private readonly pending = new Map<
    string,
    { expectedType: string; resolve: (msg: WorkerMessage) => void; reject: (err: Error) => void }
  >();
  private readyPromise: Promise<void>;

  constructor(workerId: number) {
    this.workerId = workerId;
    this.child = fork(WORKER_PATH, [], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      execArgv: [],
    });

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Worker ${workerId} did not become ready in time.`)),
        15_000,
      );
      const onMsg = (msg: WorkerMessage) => {
        if (msg && msg.type === 'ready') {
          clearTimeout(timer);
          this.child.off('message', onMsg);
          resolve();
        }
      };
      this.child.on('message', onMsg);
      this.child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Worker ${workerId} exited before ready (code=${code ?? 'null'}).`));
      });
    });

    this.child.on('message', (msg: WorkerMessage) => {
      if (!msg || typeof msg !== 'object' || !msg.requestId) return;
      const waiter = this.pending.get(msg.requestId);
      if (waiter && msg.type === waiter.expectedType) {
        this.pending.delete(msg.requestId);
        waiter.resolve(msg);
      }
    });

    this.child.on('exit', (code) => {
      for (const [reqId, waiter] of this.pending.entries()) {
        this.pending.delete(reqId);
        waiter.reject(new Error(`Worker ${workerId} exited unexpectedly (code=${code ?? 'null'}).`));
      }
    });
  }

  async init(params: {
    url: string;
    origin: string;
    eventId: string;
    tokens: string[];
  }): Promise<void> {
    this.child.send({
      type: 'init',
      workerId: this.workerId,
      url: params.url,
      origin: params.origin,
      eventId: params.eventId,
      tokens: params.tokens,
      connectTimeoutMs: CONNECT_TIMEOUT_MS,
      joinTimeoutMs: JOIN_TIMEOUT_MS,
    });
    await this.readyPromise;
  }

  sendRequest<T = WorkerMessage>(
    payload: Record<string, unknown>,
    expectedType: string,
    timeoutMs: number,
  ): Promise<T> {
    const requestId = randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(
          new Error(
            `Worker ${this.workerId} timed out waiting for ${expectedType} after ${timeoutMs}ms.`,
          ),
        );
      }, timeoutMs);

      this.pending.set(requestId, {
        expectedType,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg as T);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.child.send({ ...payload, requestId });
    });
  }

  async terminate(): Promise<void> {
    if (this.child.exitCode !== null || this.child.killed) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill('SIGKILL');
        resolve();
      }, 5_000);
      this.child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      this.child.kill('SIGTERM');
    });
  }
}

function assertNoSecretsOrPii(content: string, forbiddenNeedles: string[], label: string): void {
  if (/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(content)) {
    throw new Error(`Evidence file ${label} contains a JWT token.`);
  }
  if (/@booking\.local/i.test(content)) {
    throw new Error(`Evidence file ${label} contains a fixture email address.`);
  }
  for (const needle of forbiddenNeedles) {
    if (needle && needle.length >= 8 && content.includes(needle)) {
      throw new Error(`Evidence file ${label} contains forbidden sensitive value.`);
    }
  }
}

describe.skipIf(process.env.TIXFLOW_PERF !== '1')(
  'Isolated 2000 simultaneous authenticated WebSocket seat-map room load',
  () => {
  let fixture: Awaited<ReturnType<typeof bookingFixture>>;
  let baseUrl: string;
  let workers: LoadWorkerClient[] = [];

  beforeAll(async () => {
    fixture = await bookingFixture(TOTAL_TARGET_SESSIONS);
    baseUrl = await fixture.app.getUrl();
    const parsed = new URL(baseUrl);
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
      throw new Error(`Refusing non-local target URL: ${parsed.hostname}`);
    }
  }, 120_000);

  afterAll(async () => {
    await Promise.all(workers.map((w) => w.terminate().catch(() => undefined)));
    workers = [];
    await fixture?.close();
  }, 120_000);

  it(
    'sustains 2000 real independent authenticated sessions, holds 60s, verifies seat broadcast, cleans up, and saves sanitized evidence',
    async () => {
      const runStartMs = performance.now();
      const startedUtc = utcNow();

      const customerTokens = fixture.tokens.slice(0, TOTAL_TARGET_SESSIONS);
      expect(customerTokens.length).toBe(TOTAL_TARGET_SESSIONS);
      expect(new Set(customerTokens).size).toBe(TOTAL_TARGET_SESSIONS);

      const event = await fixture.event(4);
      const testSeat = event.seats[0]!;

      const preHealth = await probeHealth(baseUrl);
      expect(preHealth.ok).toBe(true);
      const preMetrics = await probeMetrics(baseUrl);
      expect(preMetrics.ok).toBe(true);
      expect(preMetrics.redisAdapterEnabled).toBe(true);

      workers = Array.from({ length: WORKER_COUNT }, (_, idx) => new LoadWorkerClient(idx));
      await Promise.all(
        workers.map((worker, idx) =>
          worker.init({
            url: baseUrl,
            origin: ALLOWED_ORIGIN,
            eventId: event.id,
            tokens: customerTokens.slice(
              idx * SESSIONS_PER_WORKER,
              (idx + 1) * SESSIONS_PER_WORKER,
            ),
          }),
        ),
      );

      const timeseries: TimeseriesRow[] = [];
      let currentStageIndex = 1;
      let currentStageName = STAGES[0]!.name;
      let currentStageTarget = STAGES[0]!.target;
      let currentPhase: TimeseriesRow['phase'] = 'ramp';
      let healthChecksTotal = 0;
      let healthChecksFailed = 0;
      let samplingActive = true;

      let latestHealthOk = preHealth.ok ? 1 : 0;
      let latestHealthMs = preHealth.latencyMs;
      let latestServerSockets: number | null = preMetrics.socketConnections;
      let latestValidHeldSeats: number | null = preMetrics.validHeldSeats;
      let latestConnectP50: number | null = null;
      let latestConnectP95: number | null = null;
      let latestJoinP50: number | null = null;
      let latestJoinP95: number | null = null;
      let broadcastHeldMembers = 0;
      let broadcastReleasedMembers = 0;
      let broadcastHeldP95Ms: number | null = null;

      const phaseCode = (phase: TimeseriesRow['phase']): number => {
        if (phase === 'ramp') return 1;
        if (phase === 'hold') return 2;
        if (phase === 'broadcast') return 3;
        return 4;
      };

      const pushLiveSnapshot = async (extra?: Record<string, number | null | undefined>) => {
        if (!workers.length) {
          await postLiveRoomMetrics({
            room_stage_index: currentStageIndex,
            room_stage_target: currentStageTarget,
            room_phase_code: phaseCode(currentPhase),
            room_elapsed_s: Number(((performance.now() - runStartMs) / 1000).toFixed(1)),
            room_health_ok: latestHealthOk,
            room_health_ms: latestHealthMs,
            room_health_checks_total: healthChecksTotal,
            room_health_checks_failed: healthChecksFailed,
            room_server_socket_connections: latestServerSockets,
            room_valid_held_seats: latestValidHeldSeats,
            room_broadcast_held_members: broadcastHeldMembers,
            room_broadcast_released_members: broadcastReleasedMembers,
            room_broadcast_held_p95_ms: broadcastHeldP95Ms,
            ...extra,
          });
          return;
        }
        try {
          const workerSnapshots = await Promise.all(
            workers.map((w) =>
              w.sendRequest<{ data: WorkerSnapshotData }>(
                { type: 'snapshot', drainWindow: false },
                'snapshot',
                3_000,
              ),
            ),
          );
          const snaps = workerSnapshots.map((r) => r.data);
          const attempted = snaps.reduce((sum, s) => sum + s.attempted, 0);
          const connectedActive = snaps.reduce((sum, s) => sum + s.connectedActive, 0);
          const joinedActive = snaps.reduce((sum, s) => sum + s.joinedActive, 0);
          const peakConnectedNow = snaps.reduce((sum, s) => sum + s.peakConnected, 0);
          const peakJoinedNow = snaps.reduce((sum, s) => sum + s.peakJoined, 0);
          const connectErrors = snaps.reduce((sum, s) => sum + s.connectErrors, 0);
          const joinErrors = snaps.reduce((sum, s) => sum + s.joinErrors, 0);
          const authFailures = snaps.reduce((sum, s) => sum + s.authFailures, 0);
          const unexpectedDisconnects = snaps.reduce((sum, s) => sum + s.unexpectedDisconnects, 0);
          const totalFailures = connectErrors + joinErrors + unexpectedDisconnects;
          const failureRatePct =
            attempted > 0 ? Number(((totalFailures / attempted) * 100).toFixed(3)) : 0;
          const apiMem = getMemoryMb();
          const workersRssMb = Number(snaps.reduce((sum, s) => sum + s.rssMb, 0).toFixed(1));

          await postLiveRoomMetrics({
            room_stage_index: currentStageIndex,
            room_stage_target: currentStageTarget,
            room_phase_code: phaseCode(currentPhase),
            room_elapsed_s: Number(((performance.now() - runStartMs) / 1000).toFixed(1)),
            room_attempted: attempted,
            room_connected_active: connectedActive,
            room_joined_active: joinedActive,
            room_peak_connected: peakConnectedNow,
            room_peak_joined: peakJoinedNow,
            room_connect_errors: connectErrors,
            room_join_errors: joinErrors,
            room_auth_failures: authFailures,
            room_disconnects_unexpected: unexpectedDisconnects,
            room_failure_rate_pct: failureRatePct,
            room_connect_p50_ms: latestConnectP50,
            room_connect_p95_ms: latestConnectP95,
            room_join_ack_p50_ms: latestJoinP50,
            room_join_ack_p95_ms: latestJoinP95,
            room_health_ok: latestHealthOk,
            room_health_ms: latestHealthMs,
            room_health_checks_total: healthChecksTotal,
            room_health_checks_failed: healthChecksFailed,
            room_server_socket_connections: latestServerSockets,
            room_valid_held_seats: latestValidHeldSeats,
            room_broadcast_held_members: broadcastHeldMembers,
            room_broadcast_released_members: broadcastReleasedMembers,
            room_broadcast_held_p95_ms: broadcastHeldP95Ms,
            room_api_rss_mb: apiMem.rssMb,
            room_workers_rss_mb: workersRssMb,
            ...extra,
          });
        } catch {
          /* Best-effort live metrics sampling */
        }
      };

      const collectSample = async () => {
        const [workerSnapshots, health, metrics] = await Promise.all([
          Promise.all(
            workers.map((w) =>
              w.sendRequest<{ data: WorkerSnapshotData }>(
                { type: 'snapshot', drainWindow: true },
                'snapshot',
                10_000,
              ),
            ),
          ),
          probeHealth(baseUrl),
          probeMetrics(baseUrl),
        ]);

        healthChecksTotal += 1;
        if (!health.ok) healthChecksFailed += 1;

        latestHealthOk = health.ok ? 1 : 0;
        latestHealthMs = health.latencyMs;
        latestServerSockets = metrics.socketConnections;
        latestValidHeldSeats = metrics.validHeldSeats;

        const snaps = workerSnapshots.map((r) => r.data);
        const attempted = snaps.reduce((sum, s) => sum + s.attempted, 0);
        const connectedActive = snaps.reduce((sum, s) => sum + s.connectedActive, 0);
        const joinedActive = snaps.reduce((sum, s) => sum + s.joinedActive, 0);
        const connectErrors = snaps.reduce((sum, s) => sum + s.connectErrors, 0);
        const joinErrors = snaps.reduce((sum, s) => sum + s.joinErrors, 0);
        const authFailures = snaps.reduce((sum, s) => sum + s.authFailures, 0);
        const unexpectedDisconnects = snaps.reduce((sum, s) => sum + s.unexpectedDisconnects, 0);
        const totalFailures = connectErrors + joinErrors + unexpectedDisconnects;
        const failureRatePct =
          attempted > 0 ? Number(((totalFailures / attempted) * 100).toFixed(3)) : 0;

        const windowConnectLatencies = snaps.flatMap((s) => s.windowConnectLatencies);
        const windowJoinLatencies = snaps.flatMap((s) => s.windowJoinLatencies);
        const connectP50 = percentile(windowConnectLatencies, 50);
        const connectP95 = percentile(windowConnectLatencies, 95);
        const joinP50 = percentile(windowJoinLatencies, 50);
        const joinP95 = percentile(windowJoinLatencies, 95);
        if (connectP50 !== null) latestConnectP50 = connectP50;
        if (connectP95 !== null) latestConnectP95 = connectP95;
        if (joinP50 !== null) latestJoinP50 = joinP50;
        if (joinP95 !== null) latestJoinP95 = joinP95;
        const apiMem = getMemoryMb();
        const workersRssMb = Number(snaps.reduce((sum, s) => sum + s.rssMb, 0).toFixed(1));
        const workersOpenFds = snaps.reduce((sum, s) => sum + Math.max(0, s.openFds), 0);

        timeseries.push({
          utc_ts: utcNow(),
          elapsed_s: Number(((performance.now() - runStartMs) / 1000).toFixed(1)),
          stage_name: currentStageName,
          stage_target: currentStageTarget,
          phase: currentPhase,
          attempted,
          connected_active: connectedActive,
          joined_active: joinedActive,
          connect_errors: connectErrors,
          join_errors: joinErrors,
          auth_failures: authFailures,
          disconnects_unexpected: unexpectedDisconnects,
          failure_rate_pct: failureRatePct,
          connect_p50_ms: connectP50,
          connect_p95_ms: connectP95,
          join_ack_p50_ms: joinP50,
          join_ack_p95_ms: joinP95,
          health_status: health.status,
          health_http_status: health.httpStatus,
          health_ms: health.latencyMs,
          postgres: health.postgres,
          redis: health.redis,
          server_socket_connections: metrics.socketConnections,
          valid_held_seats: metrics.validHeldSeats,
          api_rss_mb: apiMem.rssMb,
          api_heap_used_mb: apiMem.heapUsedMb,
          api_open_fds: countOpenFds(),
          workers_rss_mb: workersRssMb,
          workers_open_fds: workersOpenFds,
        });
      };

      const samplerPromise = (async () => {
        while (samplingActive) {
          const tickStart = performance.now();
          await collectSample().catch(() => undefined);
          const waitMs = Math.max(250, SAMPLE_INTERVAL_MS - (performance.now() - tickStart));
          const deadline = performance.now() + waitMs;
          while (samplingActive && performance.now() < deadline) {
            await sleep(Math.min(250, deadline - performance.now()));
          }
        }
      })();

      const liveMetricsPromise = (async () => {
        while (samplingActive) {
          const tickStart = performance.now();
          await pushLiveSnapshot();
          const waitMs = Math.max(200, LIVE_METRICS_INTERVAL_MS - (performance.now() - tickStart));
          const deadline = performance.now() + waitMs;
          while (samplingActive && performance.now() < deadline) {
            await sleep(Math.min(200, deadline - performance.now()));
          }
        }
      })();

      const stageSummaries: StageSummary[] = [];
      let cumulativeAttempted = 0;
      let cumulativeFailures = 0;

      for (let stageIdx = 0; stageIdx < STAGES.length; stageIdx += 1) {
        const stage = STAGES[stageIdx]!;
        currentStageIndex = stageIdx + 1;
        currentStageName = stage.name;
        currentStageTarget = stage.target;
        currentPhase = 'ramp';
        const stageStartUtc = utcNow();
        await pushLiveSnapshot();

        await Promise.all(
          workers.map((w) =>
            w.sendRequest({ type: 'stage_start' }, 'stage_started', 10_000),
          ),
        );

        const perWorkerTarget = Math.floor(stage.target / WORKER_COUNT);
        await Promise.all(
          workers.map((w) =>
            w.sendRequest(
              {
                type: 'ramp',
                targetCount: perWorkerTarget,
                ratePerSec: PER_WORKER_RAMP_RATE_PER_SEC,
              },
              'ramp_done',
              180_000,
            ),
          ),
        );

        currentPhase = 'hold';
        await pushLiveSnapshot();
        await sleep(stage.holdSec * 1000);

        const stageEnds = await Promise.all(
          workers.map((w) =>
            w.sendRequest<{ data: WorkerStageEndData }>({ type: 'stage_end' }, 'stage_ended', 10_000),
          ),
        );

        const endDatas = stageEnds.map((r) => r.data);
        const newAttempted = endDatas.reduce((sum, d) => sum + d.newAttempted, 0);
        const peakConnected = endDatas.reduce((sum, d) => sum + d.peakConnected, 0);
        const peakJoined = endDatas.reduce((sum, d) => sum + d.peakJoined, 0);
        const endConnected = endDatas.reduce((sum, d) => sum + d.endConnected, 0);
        const endJoined = endDatas.reduce((sum, d) => sum + d.endJoined, 0);
        const stageConnectErrors = endDatas.reduce((sum, d) => sum + d.stageConnectErrors, 0);
        const stageJoinErrors = endDatas.reduce((sum, d) => sum + d.stageJoinErrors, 0);
        const stageUnexpectedDisconnects = endDatas.reduce(
          (sum, d) => sum + d.stageUnexpectedDisconnects,
          0,
        );
        const stageFailures = stageConnectErrors + stageJoinErrors + stageUnexpectedDisconnects;
        cumulativeAttempted += newAttempted;
        cumulativeFailures += stageFailures;

        const stageConnectLatencies = endDatas.flatMap((d) => d.connectLatencies);
        const stageJoinLatencies = endDatas.flatMap((d) => d.joinLatencies);

        stageSummaries.push({
          stage_name: stage.name,
          target_sockets: stage.target,
          hold_sec: stage.holdSec,
          start_utc: stageStartUtc,
          end_utc: utcNow(),
          new_sockets_attempted: newAttempted,
          peak_connected: peakConnected,
          peak_joined: peakJoined,
          end_connected: endConnected,
          end_joined: endJoined,
          stage_connect_errors: stageConnectErrors,
          stage_join_errors: stageJoinErrors,
          stage_unexpected_disconnects: stageUnexpectedDisconnects,
          stage_failure_rate_pct:
            newAttempted > 0 ? Number(((stageFailures / newAttempted) * 100).toFixed(3)) : 0,
          cumulative_failure_rate_pct:
            cumulativeAttempted > 0
              ? Number(((cumulativeFailures / cumulativeAttempted) * 100).toFixed(3))
              : 0,
          connect_p50_ms: percentile(stageConnectLatencies, 50),
          connect_p95_ms: percentile(stageConnectLatencies, 95),
          connect_max_ms: maxVal(stageConnectLatencies),
          join_ack_p50_ms: percentile(stageJoinLatencies, 50),
          join_ack_p95_ms: percentile(stageJoinLatencies, 95),
          join_ack_max_ms: maxVal(stageJoinLatencies),
        });
      }

      // Broadcast verification at @2000: single normal seat hold (no order, no payment), then clean release
      currentStageIndex = STAGES.length + 1;
      currentStageName = 'S5_BROADCAST_VERIFY';
      currentStageTarget = TOTAL_TARGET_SESSIONS;
      currentPhase = 'broadcast';
      await pushLiveSnapshot();

      await Promise.all(
        workers.map((w) =>
          w.sendRequest(
            {
              type: 'arm_broadcast',
              eventName: 'seat:held',
              expectedEventId: event.id,
              expectedSeatId: testSeat.id,
              expectedRevision: 1,
            },
            'broadcast_armed',
            10_000,
          ),
        ),
      );

      const holdTriggerWallMs = Date.now();
      const holdStartPerf = performance.now();
      const holdRes = await fixture.hold(event.id, [testSeat.id], 0);
      const holdLatencyMs = Number((performance.now() - holdStartPerf).toFixed(2));
      const holdId = typeof holdRes.body?.id === 'string' ? holdRes.body.id : '';

      const heldBroadcastResponses = await Promise.all(
        workers.map((w) =>
          w.sendRequest<{ data: WorkerBroadcastData }>(
            {
              type: 'collect_broadcast',
              expectedCount: SESSIONS_PER_WORKER,
              timeoutMs: BROADCAST_TIMEOUT_MS,
              forbiddenStrings: [holdId, fixture.ids[0]!],
            },
            'broadcast_result',
            BROADCAST_TIMEOUT_MS + 5_000,
          ),
        ),
      );

      const heldMetrics = await probeMetrics(baseUrl);
      const heldDatas = heldBroadcastResponses.map((r) => r.data);
      const heldDeliveryLatencies = heldDatas
        .flatMap((d) => d.primaryReceivedAtMs)
        .map((ts) => Math.max(0, Number((ts - holdTriggerWallMs).toFixed(2))));

      const seatHeldVerification = {
        holdHttpStatus: holdRes.status,
        holdLatencyMs,
        expectedMembers: TOTAL_TARGET_SESSIONS,
        receivedSeatHeldMembers: heldDatas.reduce((sum, d) => sum + d.primaryMembers, 0),
        receivedInventoryUpdatedMembers: heldDatas.reduce((sum, d) => sum + d.inventoryMembers, 0),
        totalSeatHeldEvents: heldDatas.reduce((sum, d) => sum + d.totalPrimaryEvents, 0),
        totalInventoryUpdatedEvents: heldDatas.reduce((sum, d) => sum + d.totalInventoryEvents, 0),
        mismatchedPayloads: heldDatas.reduce((sum, d) => sum + d.mismatchedPayloads, 0),
        leakedForbidden: heldDatas.some((d) => d.leakedForbidden),
        deliveryP50Ms: percentile(heldDeliveryLatencies, 50),
        deliveryP95Ms: percentile(heldDeliveryLatencies, 95),
        deliveryMaxMs: maxVal(heldDeliveryLatencies),
        serverSocketConnectionsAtHold: heldMetrics.socketConnections,
        serverValidHeldSeatsAfterHold: heldMetrics.validHeldSeats,
      };
      broadcastHeldMembers = seatHeldVerification.receivedSeatHeldMembers;
      broadcastHeldP95Ms = seatHeldVerification.deliveryP95Ms;
      await pushLiveSnapshot();

      // Clean up the single test hold via normal DELETE /api/v1/holds/:id and verify seat:released broadcast
      await Promise.all(
        workers.map((w) =>
          w.sendRequest(
            {
              type: 'arm_broadcast',
              eventName: 'seat:released',
              expectedEventId: event.id,
              expectedSeatId: testSeat.id,
              expectedRevision: 2,
            },
            'broadcast_armed',
            10_000,
          ),
        ),
      );

      const releaseTriggerWallMs = Date.now();
      const releaseStartPerf = performance.now();
      const releaseRes = await fixture
        .http()
        .delete(`/api/v1/holds/${holdId}`)
        .set(fixture.headers(0));
      const releaseLatencyMs = Number((performance.now() - releaseStartPerf).toFixed(2));

      const releasedBroadcastResponses = await Promise.all(
        workers.map((w) =>
          w.sendRequest<{ data: WorkerBroadcastData }>(
            {
              type: 'collect_broadcast',
              expectedCount: SESSIONS_PER_WORKER,
              timeoutMs: BROADCAST_TIMEOUT_MS,
              forbiddenStrings: [holdId, fixture.ids[0]!],
            },
            'broadcast_result',
            BROADCAST_TIMEOUT_MS + 5_000,
          ),
        ),
      );

      const releasedMetrics = await probeMetrics(baseUrl);
      const releasedDatas = releasedBroadcastResponses.map((r) => r.data);
      const releasedDeliveryLatencies = releasedDatas
        .flatMap((d) => d.primaryReceivedAtMs)
        .map((ts) => Math.max(0, Number((ts - releaseTriggerWallMs).toFixed(2))));

      const seatReleasedVerification = {
        releaseHttpStatus: releaseRes.status,
        releaseLatencyMs,
        expectedMembers: TOTAL_TARGET_SESSIONS,
        receivedSeatReleasedMembers: releasedDatas.reduce((sum, d) => sum + d.primaryMembers, 0),
        receivedInventoryUpdatedMembers: releasedDatas.reduce(
          (sum, d) => sum + d.inventoryMembers,
          0,
        ),
        totalSeatReleasedEvents: releasedDatas.reduce((sum, d) => sum + d.totalPrimaryEvents, 0),
        totalInventoryUpdatedEvents: releasedDatas.reduce(
          (sum, d) => sum + d.totalInventoryEvents,
          0,
        ),
        mismatchedPayloads: releasedDatas.reduce((sum, d) => sum + d.mismatchedPayloads, 0),
        leakedForbidden: releasedDatas.some((d) => d.leakedForbidden),
        deliveryP50Ms: percentile(releasedDeliveryLatencies, 50),
        deliveryP95Ms: percentile(releasedDeliveryLatencies, 95),
        deliveryMaxMs: maxVal(releasedDeliveryLatencies),
        serverValidHeldSeatsAfterRelease: releasedMetrics.validHeldSeats,
      };
      broadcastReleasedMembers = seatReleasedVerification.receivedSeatReleasedMembers;
      await pushLiveSnapshot();

      // Stop 5s sampler and 1s live metrics loop before teardown
      currentStageIndex = STAGES.length + 2;
      currentPhase = 'teardown';
      samplingActive = false;
      await Promise.all([samplerPromise, liveMetricsPromise]);
      await pushLiveSnapshot();

      // Graceful teardown of all 2000 WebSocket connections across 4 workers
      const teardownStart = performance.now();
      const teardownResponses = await Promise.all(
        workers.map((w) =>
          w.sendRequest<{ data: WorkerTeardownData }>({ type: 'teardown' }, 'teardown_done', 30_000),
        ),
      );
      await Promise.all(workers.map((w) => w.terminate()));
      workers = [];
      const teardownMs = Number((performance.now() - teardownStart).toFixed(2));

      // Wait briefly for server socket counter to drain to 0
      let postMetrics = await probeMetrics(baseUrl);
      for (let attempt = 0; attempt < 20 && (postMetrics.socketConnections ?? 0) > 0; attempt += 1) {
        await sleep(250);
        postMetrics = await probeMetrics(baseUrl);
      }
      const postHealth = await probeHealth(baseUrl);

      const tdDatas = teardownResponses.map((r) => r.data);
      const totalAttempted = tdDatas.reduce((sum, d) => sum + d.attempted, 0);
      const peakConnected = tdDatas.reduce((sum, d) => sum + d.peakConnected, 0);
      const peakJoined = tdDatas.reduce((sum, d) => sum + d.peakJoined, 0);
      const totalConnectErrors = tdDatas.reduce((sum, d) => sum + d.connectErrors, 0);
      const totalJoinErrors = tdDatas.reduce((sum, d) => sum + d.joinErrors, 0);
      const totalAuthFailures = tdDatas.reduce((sum, d) => sum + d.authFailures, 0);
      const totalUnexpectedDisconnects = tdDatas.reduce(
        (sum, d) => sum + d.unexpectedDisconnects,
        0,
      );
      const allConnectLatencies = tdDatas.flatMap((d) => d.allConnectLatencies);
      const allJoinLatencies = tdDatas.flatMap((d) => d.allJoinLatencies);
      const totalErrors = totalConnectErrors + totalJoinErrors + totalUnexpectedDisconnects;
      const totalFailureRatePct =
        totalAttempted > 0 ? Number(((totalErrors / totalAttempted) * 100).toFixed(3)) : 0;

      const remainingConnected = tdDatas.reduce((sum, d) => sum + d.remainingConnected, 0);
      const remainingJoined = tdDatas.reduce((sum, d) => sum + d.remainingJoined, 0);

      const passed =
        preHealth.ok &&
        postHealth.ok &&
        totalAttempted === TOTAL_TARGET_SESSIONS &&
        peakConnected === TOTAL_TARGET_SESSIONS &&
        peakJoined === TOTAL_TARGET_SESSIONS &&
        totalConnectErrors === 0 &&
        totalJoinErrors === 0 &&
        totalAuthFailures === 0 &&
        totalUnexpectedDisconnects === 0 &&
        healthChecksFailed === 0 &&
        seatHeldVerification.holdHttpStatus === 201 &&
        seatHeldVerification.receivedSeatHeldMembers === TOTAL_TARGET_SESSIONS &&
        seatHeldVerification.receivedInventoryUpdatedMembers === TOTAL_TARGET_SESSIONS &&
        seatHeldVerification.mismatchedPayloads === 0 &&
        !seatHeldVerification.leakedForbidden &&
        seatHeldVerification.serverValidHeldSeatsAfterHold === 1 &&
        seatReleasedVerification.releaseHttpStatus === 200 &&
        seatReleasedVerification.receivedSeatReleasedMembers === TOTAL_TARGET_SESSIONS &&
        seatReleasedVerification.receivedInventoryUpdatedMembers === TOTAL_TARGET_SESSIONS &&
        seatReleasedVerification.mismatchedPayloads === 0 &&
        !seatReleasedVerification.leakedForbidden &&
        seatReleasedVerification.serverValidHeldSeatsAfterRelease === 0 &&
        remainingConnected === 0 &&
        remainingJoined === 0 &&
        postMetrics.socketConnections === 0;

      const finishedUtc = utcNow();
      const elapsedSec = Number(((performance.now() - runStartMs) / 1000).toFixed(2));

      await postLiveRoomMetrics({
        room_stage_index: STAGES.length + 3,
        room_stage_target: TOTAL_TARGET_SESSIONS,
        room_phase_code: 5,
        room_elapsed_s: elapsedSec,
        room_attempted: totalAttempted,
        room_connected_active: remainingConnected,
        room_joined_active: remainingJoined,
        room_peak_connected: peakConnected,
        room_peak_joined: peakJoined,
        room_final_connected: remainingConnected,
        room_final_joined: remainingJoined,
        room_connect_errors: totalConnectErrors,
        room_join_errors: totalJoinErrors,
        room_auth_failures: totalAuthFailures,
        room_disconnects_unexpected: totalUnexpectedDisconnects,
        room_failure_rate_pct: totalFailureRatePct,
        room_connect_p50_ms: percentile(allConnectLatencies, 50),
        room_connect_p95_ms: percentile(allConnectLatencies, 95),
        room_join_ack_p50_ms: percentile(allJoinLatencies, 50),
        room_join_ack_p95_ms: percentile(allJoinLatencies, 95),
        room_health_ok: postHealth.ok ? 1 : 0,
        room_health_ms: postHealth.latencyMs,
        room_health_checks_total: healthChecksTotal,
        room_health_checks_failed: healthChecksFailed,
        room_server_socket_connections: postMetrics.socketConnections,
        room_valid_held_seats: postMetrics.validHeldSeats,
        room_broadcast_held_members: seatHeldVerification.receivedSeatHeldMembers,
        room_broadcast_released_members: seatReleasedVerification.receivedSeatReleasedMembers,
        room_broadcast_held_p95_ms: seatHeldVerification.deliveryP95Ms,
        room_final_passed: passed ? 1 : 0,
      });

      const broadcastEvidence = {
        mode: 'isolated-local-app',
        noPayment: true,
        noAws: true,
        seatHeld: seatHeldVerification,
        seatReleased: seatReleasedVerification,
      };

      const summaryEvidence = {
        testName: 'room-load-2000-isolated',
        startedUtc,
        finishedUtc,
        elapsedSec,
        targetMode: 'isolated-local-app',
        workerProcessCount: WORKER_COUNT,
        sessionsPerWorker: SESSIONS_PER_WORKER,
        targetSessions: TOTAL_TARGET_SESSIONS,
        distinctAuthenticatedUsers: TOTAL_TARGET_SESSIONS,
        rampRatePerSecTotal: TOTAL_RAMP_RATE_PER_SEC,
        rampRatePerSecPerWorker: PER_WORKER_RAMP_RATE_PER_SEC,
        holdAt2000Sec: 60,
        noPayment: true,
        noAws: true,
        fdLimits: readFdLimits(),
        preHealth,
        postHealth,
        totals: {
          attempted: totalAttempted,
          peakConnected,
          peakJoined,
          connectErrors: totalConnectErrors,
          joinErrors: totalJoinErrors,
          authFailures: totalAuthFailures,
          unexpectedDisconnects: totalUnexpectedDisconnects,
          failureRatePct: totalFailureRatePct,
          connectP50Ms: percentile(allConnectLatencies, 50),
          connectP95Ms: percentile(allConnectLatencies, 95),
          connectMaxMs: maxVal(allConnectLatencies),
          joinAckP50Ms: percentile(allJoinLatencies, 50),
          joinAckP95Ms: percentile(allJoinLatencies, 95),
          joinAckMaxMs: maxVal(allJoinLatencies),
          healthChecksTotal,
          healthChecksFailed,
          errorReasons: mergeCounts(tdDatas.map((d) => d.errorReasons)),
          disconnectReasons: mergeCounts(tdDatas.map((d) => d.disconnectReasons)),
        },
        stages: stageSummaries,
        broadcastVerification: broadcastEvidence,
        teardown: {
          teardownMs,
          remainingConnected,
          remainingJoined,
          serverSocketConnectionsAfterTeardown: postMetrics.socketConnections,
          apiOpenFdsAfterTeardown: countOpenFds(),
        },
        passed,
      };

      const summaryJson = `${JSON.stringify(summaryEvidence, null, 2)}\n`;
      const broadcastJson = `${JSON.stringify(broadcastEvidence, null, 2)}\n`;
      const timeseriesCsv = toCsv(
        [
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
          'auth_failures',
          'disconnects_unexpected',
          'failure_rate_pct',
          'connect_p50_ms',
          'connect_p95_ms',
          'join_ack_p50_ms',
          'join_ack_p95_ms',
          'health_status',
          'health_http_status',
          'health_ms',
          'postgres',
          'redis',
          'server_socket_connections',
          'valid_held_seats',
          'api_rss_mb',
          'api_heap_used_mb',
          'api_open_fds',
          'workers_rss_mb',
          'workers_open_fds',
        ],
        timeseries,
      );
      const stagesCsv = toCsv(
        [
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
          'join_ack_p50_ms',
          'join_ack_p95_ms',
          'join_ack_max_ms',
        ],
        stageSummaries,
      );

      const forbiddenNeedles = [
        holdId,
        fixture.ids[0]!,
        process.env.JWT_SECRET ?? '',
        process.env.DATABASE_URL ?? '',
        process.env.REDIS_URL ?? '',
      ];
      assertNoSecretsOrPii(summaryJson, forbiddenNeedles, 'summary.json');
      assertNoSecretsOrPii(broadcastJson, forbiddenNeedles, 'broadcast-verification.json');
      assertNoSecretsOrPii(timeseriesCsv, forbiddenNeedles, 'timeseries-5s.csv');
      assertNoSecretsOrPii(stagesCsv, forbiddenNeedles, 'stages.csv');

      fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
      fs.writeFileSync(path.join(EVIDENCE_DIR, 'summary.json'), summaryJson, 'utf8');
      fs.writeFileSync(
        path.join(EVIDENCE_DIR, 'broadcast-verification.json'),
        broadcastJson,
        'utf8',
      );
      fs.writeFileSync(path.join(EVIDENCE_DIR, 'timeseries-5s.csv'), timeseriesCsv, 'utf8');
      fs.writeFileSync(path.join(EVIDENCE_DIR, 'stages.csv'), stagesCsv, 'utf8');

      // Assertions
      expect(totalAttempted).toBe(TOTAL_TARGET_SESSIONS);
      expect(peakConnected).toBe(TOTAL_TARGET_SESSIONS);
      expect(peakJoined).toBe(TOTAL_TARGET_SESSIONS);
      expect(totalConnectErrors).toBe(0);
      expect(totalJoinErrors).toBe(0);
      expect(totalAuthFailures).toBe(0);
      expect(totalUnexpectedDisconnects).toBe(0);
      expect(healthChecksFailed).toBe(0);

      expect(seatHeldVerification.holdHttpStatus).toBe(201);
      expect(seatHeldVerification.receivedSeatHeldMembers).toBe(TOTAL_TARGET_SESSIONS);
      expect(seatHeldVerification.receivedInventoryUpdatedMembers).toBe(TOTAL_TARGET_SESSIONS);
      expect(seatHeldVerification.mismatchedPayloads).toBe(0);
      expect(seatHeldVerification.leakedForbidden).toBe(false);
      expect(seatHeldVerification.serverValidHeldSeatsAfterHold).toBe(1);

      expect(seatReleasedVerification.releaseHttpStatus).toBe(200);
      expect(seatReleasedVerification.receivedSeatReleasedMembers).toBe(TOTAL_TARGET_SESSIONS);
      expect(seatReleasedVerification.receivedInventoryUpdatedMembers).toBe(TOTAL_TARGET_SESSIONS);
      expect(seatReleasedVerification.mismatchedPayloads).toBe(0);
      expect(seatReleasedVerification.leakedForbidden).toBe(false);
      expect(seatReleasedVerification.serverValidHeldSeatsAfterRelease).toBe(0);

      expect(remainingConnected).toBe(0);
      expect(remainingJoined).toBe(0);
      expect(postMetrics.socketConnections).toBe(0);
      expect(postHealth.ok).toBe(true);
    },
    600_000,
  );
});
