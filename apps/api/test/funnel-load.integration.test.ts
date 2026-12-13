import 'reflect-metadata';
import type * as MockProviderModule from '../src/payments/providers/mock.provider';
import type * as PaymentProviderModule from '../src/payments/payment-provider';
import type * as RoomModule from '../src/waiting-room/waiting-room.service';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type * as ThrottlerModule from '@nestjs/throttler';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, statfsSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bookingFixture } from './booking-fixture';

const require = createRequire(import.meta.url);
const { PaymentProvider } =
  require('../dist/payments/payment-provider.js') as typeof PaymentProviderModule;
const { mockEventSchema, signMockEvent } =
  require('../dist/payments/providers/mock.provider.js') as typeof MockProviderModule;
const { WaitingRoomService } =
  require('../dist/waiting-room/waiting-room.service.js') as typeof RoomModule;
const { getStorageToken } =
  require('@nestjs/throttler') as typeof ThrottlerModule;

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const EVIDENCE_DIR = join(REPO_ROOT, 'docs', 'evidence', 'booking-2000', 'funnel');
const EVIDENCE_JSON_PATH = join(EVIDENCE_DIR, 'funnel-load-evidence.json');
const EVIDENCE_MD_PATH = join(EVIDENCE_DIR, 'funnel-load-evidence.md');
const LIVE_METRICS_URL = 'http://127.0.0.1:19191/metrics';

const TOTAL_USERS = 2000;
const ADMISSION_CAPACITY = 100;
const CONCURRENCY_CAP = 10; // Bounded within 8-12
const MIN_FREE_DISK_BYTES = 20 * 1024 * 1024; // 20 MiB guardrail for tight disk
const TEST_TIMEOUT_MS = 600_000; // 10 minutes
const HOOK_TIMEOUT_MS = 180_000; // 3 minutes for 2000-user fixture setup/cleanup

interface LatencySummary {
  count: number;
  wallClockMs: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

interface AssertionRecord {
  name: string;
  passed: boolean;
  expected: string | number | boolean;
  actual: string | number | boolean;
}

interface WaveSummary {
  wave: number;
  batchSize: number;
  startedAtUtc: string;
  completedAtUtc: string;
  durationMs: number;
  promotedCount: number;
  holdsOk: number;
  ordersOk: number;
  paymentsOk: number;
  webhooksOk: number;
  leavesOk: number;
  errors: number;
  peakActiveReported: number;
}

interface FunnelEvidence {
  schemaVersion: string;
  testFile: string;
  generatedAtUtc: string;
  suiteStartedAtUtc: string;
  suiteCompletedAtUtc: string;
  totalDurationMs: number;
  environment: {
    nodeEnv: string;
    localOnlyTestDb: string;
    localOnlyRedis: string;
    httpOrigin: string;
    storageFreeMb: number;
    paymentProviderMode: 'provider-override-mock';
    externalNetworkCalls: number;
    providerCounters: {
      createPaymentCalls: number;
      verifyWebhookCalls: number;
      getPaymentStatusCalls: number;
    };
  };
  throttlerOverride: {
    applied: boolean;
    scope: string;
    guardedBy: string[];
    interceptedCalls: number;
    restoredInAfterAll: boolean;
    productionLimitsModified: boolean;
  };
  workload: {
    totalUsers: number;
    admissionCapacity: number;
    concurrencyCap: number;
    observedPeakConcurrency: number;
    totalWaves: number;
    targetPurchases: number;
    completedPurchases: number;
    errorsTotal: number;
  };
  stages: {
    join: {
      startedAtUtc: string;
      completedAtUtc: string;
      statusCounts: Record<string, number>;
      admittedInitial: number;
      waitingInitial: number;
      maxReportedActive: number;
      latency: LatencySummary;
    } | null;
    checkoutFunnel: {
      startedAtUtc: string;
      completedAtUtc: string;
      wallClockMs: number;
      promotionsLatency: LatencySummary;
      holdLatency: LatencySummary;
      orderLatency: LatencySummary;
      paymentCreateLatency: LatencySummary;
      webhookLatency: LatencySummary;
      leaveLatency: LatencySummary;
      waves: WaveSummary[];
    } | null;
    reconcile: {
      startedAtUtc: string;
      completedAtUtc: string;
      durationMs: number;
    } | null;
  };
  reconciledCounts: {
    waitingRoomSessionsDb: number;
    seatHoldsDb: number;
    paidOrdersDb: number;
    succeededPaymentsDb: number;
    webhookEventsDb: number;
    ticketsTotalDb: number;
    validTicketsDb: number;
    distinctTicketSeatsDb: number;
    distinctTicketOrderItemsDb: number;
    distinctTicketOwnersDb: number;
    soldSeatsDb: number;
    soldSeatsHoldIdClearedDb: number;
    nonSoldSeatsDb: number;
    paymentSucceededAuditsDb: number;
    redisActiveRemaining: number;
    redisQueueRemaining: number;
    oversellCount: number;
  } | null;
  cleanup: {
    redisKeysDeleted: boolean;
    redisKeysRemaining: number;
    throttlerRestored: boolean;
    fixtureClosed: boolean;
    completedAtUtc: string | null;
  };
  assertions: AssertionRecord[];
  summary: {
    allAssertionsPassed: boolean;
    totalAssertions: number;
    passedAssertions: number;
    failedAssertions: number;
  };
}

class LocalMockPaymentProvider extends PaymentProvider {
  readonly name = 'mock' as const;
  private readonly sessionsByOrderCode = new Map<
    number,
    {
      paymentId: string;
      reference: string;
      orderCode: number;
      amountVnd: number;
      status: PaymentProviderModule.VerifiedPaymentStatus;
    }
  >();
  private readonly sessionsByPaymentId = new Map<
    string,
    {
      paymentId: string;
      reference: string;
      orderCode: number;
      amountVnd: number;
    }
  >();

  createPaymentCalls = 0;
  verifyWebhookCalls = 0;
  getPaymentStatusCalls = 0;

  constructor(private readonly signingKey: string) {
    super();
  }

  getSessionByPaymentId(paymentId: string) {
    return this.sessionsByPaymentId.get(paymentId) ?? null;
  }

  async createPayment(
    input: PaymentProviderModule.CreatePaymentInput,
  ): Promise<PaymentProviderModule.PaymentSession> {
    this.createPaymentCalls += 1;
    const reference = `mock:${input.paymentId}`;
    const record = {
      paymentId: input.paymentId,
      reference,
      orderCode: input.orderCode,
      amountVnd: input.amountVnd,
      status: 'PENDING' as PaymentProviderModule.VerifiedPaymentStatus,
    };
    this.sessionsByOrderCode.set(input.orderCode, record);
    this.sessionsByPaymentId.set(input.paymentId, {
      paymentId: input.paymentId,
      reference,
      orderCode: input.orderCode,
      amountVnd: input.amountVnd,
    });
    return {
      reference,
      orderCode: input.orderCode,
      amountVnd: input.amountVnd,
      checkoutUrl: `http://127.0.0.1:3000/dev-payments/${input.paymentId}`,
    };
  }

  async verifyWebhook(payload: unknown): Promise<PaymentProviderModule.VerifiedPaymentEvent> {
    this.verifyWebhookCalls += 1;
    const candidate = payload as { data?: unknown; signature?: unknown } | null;
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      typeof candidate.signature !== 'string' ||
      !/^[a-f0-9]{64}$/.test(candidate.signature)
    ) {
      throw new BadRequestException('Invalid mock webhook payload.');
    }
    const parsed = mockEventSchema.safeParse(candidate.data);
    if (!parsed.success) {
      throw new BadRequestException('Invalid mock webhook event data.');
    }
    const expected = signMockEvent(parsed.data, this.signingKey).signature;
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(candidate.signature, 'utf8');
    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      throw new BadRequestException('Invalid mock webhook signature.');
    }
    const existing = this.sessionsByOrderCode.get(parsed.data.orderCode);
    if (existing) {
      existing.status = parsed.data.status;
    }
    return parsed.data;
  }

  async getPaymentStatus(orderCode: number): Promise<PaymentProviderModule.VerifiedPaymentEvent> {
    this.getPaymentStatusCalls += 1;
    const session = this.sessionsByOrderCode.get(orderCode);
    if (!session) {
      throw new NotFoundException('Mock payment session not found.');
    }
    return {
      provider: this.name,
      eventId: `mock:${session.paymentId}:${session.status}`,
      reference: session.reference,
      orderCode: session.orderCode,
      amountVnd: session.amountVnd,
      amountMode: 'TOTAL',
      currency: 'VND',
      status: session.status,
    };
  }
}

class LiveFunnelMetricsReporter {
  private readonly startedAtMs = performance.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight = 0;
  private peakConcurrency = 0;
  private readonly values: Record<string, number> = {
    funnel_stage: 0,
    funnel_done: 0,
    funnel_elapsed_ms: 0,
    funnel_target_users: TOTAL_USERS,
    funnel_capacity: ADMISSION_CAPACITY,
    funnel_concurrency_cap: CONCURRENCY_CAP,
    funnel_inflight_requests: 0,
    funnel_peak_concurrency: 0,
    funnel_wave_current: 0,
    funnel_waves_completed: 0,
    funnel_joins_completed: 0,
    funnel_joins_admitted: 0,
    funnel_joins_waiting: 0,
    funnel_admissions_promoted: 0,
    funnel_holds_ok: 0,
    funnel_orders_ok: 0,
    funnel_payments_ok: 0,
    funnel_webhooks_ok: 0,
    funnel_leaves_ok: 0,
    funnel_purchases_completed: 0,
    funnel_errors_total: 0,
    funnel_peak_active_leases: 0,
    funnel_reconciled_tickets: 0,
    funnel_reconciled_sold_seats: 0,
    funnel_oversell_count: 0,
    funnel_assertions_total: 0,
    funnel_assertions_passed: 0,
    funnel_assertions_failed: 0,
  };

  get observedPeakConcurrency(): number {
    return this.peakConcurrency;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.push();
    }, 1000);
    this.timer.unref();
    void this.push();
  }

  beginRequest() {
    this.inflight += 1;
    if (this.inflight > this.peakConcurrency) {
      this.peakConcurrency = this.inflight;
    }
    this.values.funnel_inflight_requests = this.inflight;
    this.values.funnel_peak_concurrency = this.peakConcurrency;
  }

  endRequest() {
    this.inflight = Math.max(0, this.inflight - 1);
    this.values.funnel_inflight_requests = this.inflight;
  }

  set(patch: Record<string, number>) {
    for (const [key, value] of Object.entries(patch)) {
      if (key.startsWith('funnel_') && typeof value === 'number' && Number.isFinite(value)) {
        this.values[key] = value;
      }
    }
    this.values.funnel_elapsed_ms = roundMs(performance.now() - this.startedAtMs);
  }

  setMax(key: string, candidate: number) {
    if (!key.startsWith('funnel_') || !Number.isFinite(candidate)) return;
    if (candidate > (this.values[key] ?? 0)) {
      this.values[key] = candidate;
    }
  }

  increment(key: string, delta = 1) {
    if (!key.startsWith('funnel_') || !Number.isFinite(delta)) return;
    this.values[key] = (this.values[key] ?? 0) + delta;
  }

  stage(stageNumber: number, patch: Record<string, number> = {}) {
    this.set({ ...patch, funnel_stage: stageNumber });
    void this.push();
  }

  async stopAndFlush(patch: Record<string, number> = {}) {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.set({ ...patch, funnel_done: 1 });
    await this.push();
  }

  private async push() {
    this.values.funnel_elapsed_ms = roundMs(performance.now() - this.startedAtMs);
    const payload: Record<string, number> = {};
    for (const [key, value] of Object.entries(this.values)) {
      if (key.startsWith('funnel_') && typeof value === 'number' && Number.isFinite(value)) {
        payload[key] = value;
      }
    }
    try {
      await fetch(LIVE_METRICS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(500),
      });
    } catch {
      // Best-effort local metrics sink; never fail or stall tests.
    }
  }
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return roundMs(sorted[idx]!);
}

function summarizeLatencies(samples: number[], wallClockMs: number): LatencySummary {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    wallClockMs: roundMs(wallClockMs),
    minMs: sorted.length ? roundMs(sorted[0]!) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? roundMs(sorted[sorted.length - 1]!) : 0,
  };
}

function countStatuses(statuses: number[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const status of statuses) {
    const key = String(status);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function assertLocalEnvironmentAndStorage(serverAddress: AddressInfo) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error(`Refusing funnel load test outside NODE_ENV=test (got ${process.env.NODE_ENV}).`);
  }
  const dbUrl = new URL(process.env.DATABASE_URL ?? '');
  if (
    !['127.0.0.1', 'localhost'].includes(dbUrl.hostname) ||
    dbUrl.port !== '55432' ||
    dbUrl.pathname !== '/tixflow_test'
  ) {
    throw new Error('Refusing non-isolated PostgreSQL target.');
  }
  const redisUrl = new URL(process.env.REDIS_URL ?? '');
  if (!['127.0.0.1', 'localhost'].includes(redisUrl.hostname)) {
    throw new Error(`Refusing non-local Redis target host: ${redisUrl.hostname}`);
  }
  const host = serverAddress.address === '::1' ? '127.0.0.1' : serverAddress.address;
  if (!['127.0.0.1', 'localhost'].includes(host)) {
    throw new Error(`Refusing non-loopback HTTP server address: ${serverAddress.address}`);
  }

  const fsStats = statfsSync(REPO_ROOT);
  const availBytes = Number(fsStats.bavail) * Number(fsStats.bsize);
  if (availBytes < MIN_FREE_DISK_BYTES) {
    throw new Error(
      `Insufficient free disk space for evidence capture (${Math.floor(availBytes / (1024 * 1024))} MiB available, require >= ${MIN_FREE_DISK_BYTES / (1024 * 1024)} MiB).`,
    );
  }

  return {
    nodeEnv: process.env.NODE_ENV,
    localOnlyTestDb: `${dbUrl.protocol}//${dbUrl.hostname}:${dbUrl.port}${dbUrl.pathname}`,
    localOnlyRedis: `${redisUrl.protocol}//${redisUrl.hostname}:${redisUrl.port || 'default'}`,
    httpOrigin: `http://${host}:${serverAddress.port}`,
    storageFreeMb: Math.round((availBytes / (1024 * 1024)) * 10) / 10,
  };
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) return;
        results[index] = await worker(items[index]!, index);
      }
    }),
  );
  return results;
}

interface HttpJsonResponse {
  status: number;
  latencyMs: number;
  body: Record<string, unknown> | null;
}

function createLocalHttpClient(
  host: string,
  port: number,
  agent: http.Agent,
  liveMetrics: LiveFunnelMetricsReporter,
) {
  return function requestJson(
    method: 'GET' | 'POST' | 'DELETE',
    requestPath: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<HttpJsonResponse> {
    return new Promise((resolvePromise) => {
      liveMetrics.beginRequest();
      const started = performance.now();
      const payload = options.body !== undefined ? JSON.stringify(options.body) : null;
      const headers: Record<string, string | number> = {
        Accept: 'application/json',
      };
      if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
      }
      if (payload !== null) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }

      const req = http.request(
        {
          host,
          port,
          method,
          path: requestPath,
          agent,
          headers,
          timeout: 30_000,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const latencyMs = performance.now() - started;
            liveMetrics.endRequest();
            const raw = Buffer.concat(chunks).toString('utf8');
            let parsed: Record<string, unknown> | null = null;
            try {
              parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
            } catch {
              parsed = null;
            }
            resolvePromise({
              status: res.statusCode ?? 0,
              latencyMs,
              body: parsed,
            });
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error('HTTP_TIMEOUT'));
      });

      req.on('error', () => {
        const latencyMs = performance.now() - started;
        liveMetrics.endRequest();
        resolvePromise({
          status: 0,
          latencyMs,
          body: null,
        });
      });

      if (payload !== null) {
        req.write(payload);
      }
      req.end();
    });
  };
}

function check(
  assertions: AssertionRecord[],
  name: string,
  actual: string | number | boolean,
  expected: string | number | boolean,
) {
  assertions.push({
    name,
    passed: actual === expected,
    expected,
    actual,
  });
  expect(actual, name).toBe(expected);
}

function renderMarkdown(evidence: FunnelEvidence): string {
  const lines: string[] = [];
  lines.push('# End-to-End 2,000-User Booking Funnel Load Evidence (Local Isolated)');
  lines.push('');
  lines.push(`- **Generated (UTC):** \`${evidence.generatedAtUtc}\``);
  lines.push(`- **Suite Window (UTC):** \`${evidence.suiteStartedAtUtc}\` -> \`${evidence.suiteCompletedAtUtc}\` (${evidence.totalDurationMs} ms)`);
  lines.push(`- **Local Test DB:** \`${evidence.environment.localOnlyTestDb}\``);
  lines.push(`- **Local Test Redis:** \`${evidence.environment.localOnlyRedis}\``);
  lines.push(`- **HTTP Origin:** \`${evidence.environment.httpOrigin}\``);
  lines.push(`- **Storage Free at Start:** \`${evidence.environment.storageFreeMb} MiB\``);
  lines.push(
    `- **Payment Provider:** \`${evidence.environment.paymentProviderMode}\` (external calls: \`${evidence.environment.externalNetworkCalls}\`, createPayment=\`${evidence.environment.providerCounters.createPaymentCalls}\`, verifyWebhook=\`${evidence.environment.providerCounters.verifyWebhookCalls}\`)`,
  );
  lines.push(
    `- **Throttler Override:** Test-only in-process \`ThrottlerStorage.increment\` override strictly guarded to \`NODE_ENV=test\` + loopback + isolated local DB/Redis (intercepted=\`${evidence.throttlerOverride.interceptedCalls}\`, restored=\`${evidence.throttlerOverride.restoredInAfterAll}\`, productionLimitsModified=\`${evidence.throttlerOverride.productionLimitsModified}\`).`,
  );
  lines.push(
    `- **Overall Result:** **${evidence.summary.allAssertionsPassed ? 'PASS' : 'FAIL'}** (${evidence.summary.passedAssertions}/${evidence.summary.totalAssertions} assertions passed)`,
  );
  lines.push('');

  lines.push('## Workload Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | --- |');
  lines.push(`| Total Independent Users | \`${evidence.workload.totalUsers}\` |`);
  lines.push(`| Waiting Room Capacity | \`${evidence.workload.admissionCapacity}\` |`);
  lines.push(`| Configured Concurrency Cap | \`${evidence.workload.concurrencyCap}\` |`);
  lines.push(`| Observed Peak Concurrency | \`${evidence.workload.observedPeakConcurrency}\` |`);
  lines.push(`| Waves Processed | \`${evidence.workload.totalWaves}\` |`);
  lines.push(`| Completed Mock Purchases | \`${evidence.workload.completedPurchases} / ${evidence.workload.targetPurchases}\` |`);
  lines.push(`| Errors Total | \`${evidence.workload.errorsTotal}\` |`);
  lines.push('');

  if (evidence.stages.join) {
    const j = evidence.stages.join;
    lines.push('## Stage 1: Waiting Room Join (2,000 Independent Sessions)');
    lines.push('');
    lines.push(`- **Window (UTC):** \`${j.startedAtUtc}\` -> \`${j.completedAtUtc}\``);
    lines.push(`- **HTTP Status Counts:** \`${JSON.stringify(j.statusCounts)}\``);
    lines.push(`- **Initial Split:** ADMITTED=\`${j.admittedInitial}\`, WAITING=\`${j.waitingInitial}\`, maxReportedActive=\`${j.maxReportedActive}\``);
    lines.push(
      `- **Latency (ms):** wall=${j.latency.wallClockMs}, min=${j.latency.minMs}, p50=${j.latency.p50Ms}, p95=${j.latency.p95Ms}, p99=${j.latency.p99Ms}, max=${j.latency.maxMs}`,
    );
    lines.push('');
  }

  if (evidence.stages.checkoutFunnel) {
    const c = evidence.stages.checkoutFunnel;
    lines.push('## Stage 2: Wave-by-Wave Admitted Checkout Funnel');
    lines.push('');
    lines.push(`- **Window (UTC):** \`${c.startedAtUtc}\` -> \`${c.completedAtUtc}\` (wall=${c.wallClockMs} ms)`);
    lines.push('');
    lines.push('| Step | Count | Min (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    const stepRows: Array<[string, LatencySummary]> = [
      ['Waiting-room promotion poll', c.promotionsLatency],
      ['Seat hold', c.holdLatency],
      ['Order create', c.orderLatency],
      ['Mock payment create', c.paymentCreateLatency],
      ['Signed mock webhook', c.webhookLatency],
      ['Waiting-room leave', c.leaveLatency],
    ];
    for (const [label, s] of stepRows) {
      lines.push(
        `| ${label} | ${s.count} | ${s.minMs} | ${s.p50Ms} | ${s.p95Ms} | ${s.p99Ms} | ${s.maxMs} |`,
      );
    }
    lines.push('');
  }

  if (evidence.reconciledCounts) {
    const r = evidence.reconciledCounts;
    lines.push('## Stage 3: Reconciled DB & Redis Invariants');
    lines.push('');
    lines.push('| Invariant | Actual |');
    lines.push('| --- | --- |');
    lines.push(`| WaitingRoomSession rows | \`${r.waitingRoomSessionsDb}\` |`);
    lines.push(`| SeatHold rows | \`${r.seatHoldsDb}\` |`);
    lines.push(`| PAID Order rows | \`${r.paidOrdersDb}\` |`);
    lines.push(`| SUCCEEDED Payment rows | \`${r.succeededPaymentsDb}\` |`);
    lines.push(`| WebhookEvent rows | \`${r.webhookEventsDb}\` |`);
    lines.push(`| Tickets total / VALID | \`${r.ticketsTotalDb}\` / \`${r.validTicketsDb}\` |`);
    lines.push(`| Distinct ticket seatIds / orderItemIds / ownerIds | \`${r.distinctTicketSeatsDb}\` / \`${r.distinctTicketOrderItemsDb}\` / \`${r.distinctTicketOwnersDb}\` |`);
    lines.push(`| SOLD seats / holdId cleared / non-SOLD | \`${r.soldSeatsDb}\` / \`${r.soldSeatsHoldIdClearedDb}\` / \`${r.nonSoldSeatsDb}\` |`);
    lines.push(`| PAYMENT_SUCCEEDED audit rows | \`${r.paymentSucceededAuditsDb}\` |`);
    lines.push(`| Redis active / queue remaining | \`${r.redisActiveRemaining}\` / \`${r.redisQueueRemaining}\` |`);
    lines.push(`| Oversell count | \`${r.oversellCount}\` |`);
    lines.push('');
  }

  lines.push('## Assertions');
  lines.push('');
  lines.push('| Assertion | Expected | Actual | Result |');
  lines.push('| --- | --- | --- | --- |');
  for (const a of evidence.assertions) {
    lines.push(`| ${a.name} | \`${a.expected}\` | \`${a.actual}\` | ${a.passed ? 'PASS' : 'FAIL'} |`);
  }
  lines.push('');

  lines.push('## Cleanup');
  lines.push('');
  lines.push(`- **Redis Keys Deleted:** \`${evidence.cleanup.redisKeysDeleted}\` (remaining: \`${evidence.cleanup.redisKeysRemaining}\`)`);
  lines.push(`- **Throttler Restored:** \`${evidence.cleanup.throttlerRestored}\``);
  lines.push(`- **Fixture Closed:** \`${evidence.cleanup.fixtureClosed}\``);
  lines.push(`- **Cleanup Completed (UTC):** \`${evidence.cleanup.completedAtUtc ?? 'pending'}\``);
  lines.push('');

  return lines.join('\n');
}

describe.skipIf(process.env.TIXFLOW_PERF !== '1')(
  'Isolated local 2000-user end-to-end waiting-room -> hold -> order -> mock payment funnel',
  () => {
    const signingKey = `${randomUUID()}${randomUUID()}`;
    const mockProvider = new LocalMockPaymentProvider(signingKey);
    const liveMetrics = new LiveFunnelMetricsReporter();
    const suiteStartedAtUtc = new Date().toISOString();
    const suiteWallStart = performance.now();

    let f: Awaited<ReturnType<typeof bookingFixture>>;
    let room: RoomModule.WaitingRoomService;
    let serverAddress: AddressInfo;
    let envInfo: ReturnType<typeof assertLocalEnvironmentAndStorage>;
    let httpAgent: http.Agent | null = null;
    let throttlerStorage: ThrottlerStorage | null = null;
    let originalThrottlerIncrement: ThrottlerStorage['increment'] | null = null;
    let throttlerInterceptedCalls = 0;

    const createdEventIds: string[] = [];
    const assertions: AssertionRecord[] = [];
    let joinStage: FunnelEvidence['stages']['join'] = null;
    let checkoutStage: FunnelEvidence['stages']['checkoutFunnel'] = null;
    let reconcileStage: FunnelEvidence['stages']['reconcile'] = null;
    let reconciledCounts: FunnelEvidence['reconciledCounts'] = null;
    let completedPurchases = 0;
    let errorsTotal = 0;

    beforeAll(async () => {
      liveMetrics.start();
      f = await bookingFixture(TOTAL_USERS, mockProvider);
      room = f.app.get(WaitingRoomService);

      const addr = f.app.getHttpServer().address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Expected TCP AddressInfo for local test HTTP server.');
      }
      serverAddress = addr;
      envInfo = assertLocalEnvironmentAndStorage(serverAddress);

      // Verify local DB and Redis responsiveness before starting workload.
      await f.db.$queryRaw`SELECT 1`;
      const pong = await room.redis.ping();
      if (pong !== 'PONG') {
        throw new Error(`Unexpected local Redis ping response: ${pong}`);
      }

      // Test-only in-process throttler override strictly guarded to local isolated NODE_ENV=test loopback fixture.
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

      httpAgent = new http.Agent({
        keepAlive: true,
        maxSockets: CONCURRENCY_CAP + 4,
      });
    }, HOOK_TIMEOUT_MS);

    afterAll(async () => {
      let redisKeysDeleted = false;
      let redisKeysRemaining = -1;
      let throttlerRestored = false;
      let fixtureClosed = false;

      try {
        if (httpAgent) {
          httpAgent.destroy();
          httpAgent = null;
        }
        if (throttlerStorage && originalThrottlerIncrement) {
          throttlerStorage.increment = originalThrottlerIncrement;
          throttlerRestored = true;
        }
        if (room) {
          let remaining = 0;
          for (const eventId of createdEventIds) {
            const keys = room.keys(eventId);
            await room.redis.del(...keys);
            remaining += await room.redis.exists(...keys);
          }
          redisKeysDeleted = true;
          redisKeysRemaining = remaining;
        }
      } finally {
        if (f) {
          await f.close();
          fixtureClosed = true;
        }
        const cleanupCompletedAtUtc = new Date().toISOString();
        const passedAssertions = assertions.filter((a) => a.passed).length;
        const failedAssertions = assertions.length - passedAssertions;

        await liveMetrics.stopAndFlush({
          funnel_stage: 4,
          funnel_assertions_total: assertions.length,
          funnel_assertions_passed: passedAssertions,
          funnel_assertions_failed: failedAssertions,
        });

        if (envInfo) {
          const evidence: FunnelEvidence = {
            schemaVersion: '1.0.0',
            testFile: 'apps/api/test/funnel-load.integration.test.ts',
            generatedAtUtc: cleanupCompletedAtUtc,
            suiteStartedAtUtc,
            suiteCompletedAtUtc: cleanupCompletedAtUtc,
            totalDurationMs: roundMs(performance.now() - suiteWallStart),
            environment: {
              ...envInfo,
              paymentProviderMode: 'provider-override-mock',
              externalNetworkCalls: 0,
              providerCounters: {
                createPaymentCalls: mockProvider.createPaymentCalls,
                verifyWebhookCalls: mockProvider.verifyWebhookCalls,
                getPaymentStatusCalls: mockProvider.getPaymentStatusCalls,
              },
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
              interceptedCalls: throttlerInterceptedCalls,
              restoredInAfterAll: throttlerRestored,
              productionLimitsModified: false,
            },
            workload: {
              totalUsers: TOTAL_USERS,
              admissionCapacity: ADMISSION_CAPACITY,
              concurrencyCap: CONCURRENCY_CAP,
              observedPeakConcurrency: liveMetrics.observedPeakConcurrency,
              totalWaves: checkoutStage?.waves.length ?? 0,
              targetPurchases: TOTAL_USERS,
              completedPurchases,
              errorsTotal,
            },
            stages: {
              join: joinStage,
              checkoutFunnel: checkoutStage,
              reconcile: reconcileStage,
            },
            reconciledCounts,
            cleanup: {
              redisKeysDeleted,
              redisKeysRemaining,
              throttlerRestored,
              fixtureClosed,
              completedAtUtc: cleanupCompletedAtUtc,
            },
            assertions,
            summary: {
              allAssertionsPassed: assertions.length > 0 && failedAssertions === 0,
              totalAssertions: assertions.length,
              passedAssertions,
              failedAssertions,
            },
          };

          mkdirSync(EVIDENCE_DIR, { recursive: true });
          writeFileSync(EVIDENCE_JSON_PATH, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
          writeFileSync(EVIDENCE_MD_PATH, `${renderMarkdown(evidence)}\n`, 'utf8');
        }
      }
    }, HOOK_TIMEOUT_MS);

    it(
      'completes 2000-user waiting-room -> hold -> order -> mock payment -> webhook -> leave funnel with zero oversell',
      { timeout: TEST_TIMEOUT_MS },
      async () => {
        const host = serverAddress.address === '::1' ? '127.0.0.1' : serverAddress.address;
        const requestJson = createLocalHttpClient(host, serverAddress.port, httpAgent!, liveMetrics);

        const event = await f.event(TOTAL_USERS);
        createdEventIds.push(event.id);
        await f.db.event.update({
          where: { id: event.id },
          data: { waitingRoomEnabled: true, waitingRoomCapacity: ADMISSION_CAPACITY },
        });
        check(assertions, 'Event provisioned with 2000 distinct seats', event.seats.length, TOTAL_USERS);

        // =========================================================================
        // STAGE 1: All 2,000 independent sessions join waiting room (capacity 100)
        // =========================================================================
        const joinStartedAtUtc = new Date().toISOString();
        liveMetrics.stage(1);
        const joinWallStart = performance.now();

        const userIndices = Array.from({ length: TOTAL_USERS }, (_, idx) => idx);
        let maxReportedActive = 0;

        const joinResults = await runWithConcurrency(userIndices, CONCURRENCY_CAP, async (userIndex) => {
          const res = await requestJson('POST', `/api/v1/events/${event.id}/waiting-room/join`, {
            token: f.tokens[userIndex]!,
          });
          liveMetrics.increment('funnel_joins_completed');
          const state = typeof res.body?.state === 'string' ? res.body.state : 'UNKNOWN';
          const active = typeof res.body?.active === 'number' ? res.body.active : 0;
          if (active > maxReportedActive) maxReportedActive = active;
          liveMetrics.setMax('funnel_peak_active_leases', active);
          if (res.status === 201 && state === 'ADMITTED') {
            liveMetrics.increment('funnel_joins_admitted');
          } else if (res.status === 201 && state === 'WAITING') {
            liveMetrics.increment('funnel_joins_waiting');
          } else {
            errorsTotal += 1;
            liveMetrics.increment('funnel_errors_total');
          }
          return {
            userIndex,
            status: res.status,
            latencyMs: res.latencyMs,
            state,
            position: typeof res.body?.position === 'number' ? res.body.position : Number.MAX_SAFE_INTEGER,
            admissionToken:
              typeof res.body?.admissionToken === 'string' ? res.body.admissionToken : null,
          };
        });

        const joinWallMs = performance.now() - joinWallStart;
        const admittedInitial = joinResults.filter(
          (r) => r.status === 201 && r.state === 'ADMITTED' && r.admissionToken !== null,
        );
        const waitingInitial = joinResults
          .filter((r) => r.status === 201 && r.state === 'WAITING')
          .sort((a, b) => a.position - b.position);

        joinStage = {
          startedAtUtc: joinStartedAtUtc,
          completedAtUtc: new Date().toISOString(),
          statusCounts: countStatuses(joinResults.map((r) => r.status)),
          admittedInitial: admittedInitial.length,
          waitingInitial: waitingInitial.length,
          maxReportedActive,
          latency: summarizeLatencies(
            joinResults.map((r) => r.latencyMs),
            joinWallMs,
          ),
        };

        const [redisActiveAfterJoin, redisQueueAfterJoin, dbSessionsAfterJoin] = await Promise.all([
          room.redis.zcard(room.keys(event.id)[1]!),
          room.redis.zcard(room.keys(event.id)[0]!),
          f.db.waitingRoomSession.count({ where: { eventId: event.id } }),
        ]);

        check(
          assertions,
          'Stage 1: all 2000 waiting-room joins return HTTP 201',
          joinResults.filter((r) => r.status === 201).length,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Stage 1: exactly 100 initial ADMITTED sessions',
          admittedInitial.length,
          ADMISSION_CAPACITY,
        );
        check(
          assertions,
          'Stage 1: exactly 1900 initial WAITING sessions',
          waitingInitial.length,
          TOTAL_USERS - ADMISSION_CAPACITY,
        );
        check(
          assertions,
          'Stage 1: Redis active lease count === 100',
          redisActiveAfterJoin,
          ADMISSION_CAPACITY,
        );
        check(
          assertions,
          'Stage 1: Redis queue count === 1900',
          redisQueueAfterJoin,
          TOTAL_USERS - ADMISSION_CAPACITY,
        );
        check(
          assertions,
          'Stage 1: DB WaitingRoomSession count === 2000',
          dbSessionsAfterJoin,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Stage 1: max reported active never exceeded capacity 100',
          maxReportedActive <= ADMISSION_CAPACITY,
          true,
        );

        // =========================================================================
        // STAGE 2: Wave-by-wave admitted checkout -> mock payment -> webhook -> leave
        // =========================================================================
        const checkoutStartedAtUtc = new Date().toISOString();
        const checkoutWallStart = performance.now();
        liveMetrics.stage(2);

        const promotionLatencies: number[] = [];
        const holdLatencies: number[] = [];
        const orderLatencies: number[] = [];
        const paymentLatencies: number[] = [];
        const webhookLatencies: number[] = [];
        const leaveLatencies: number[] = [];
        const waves: WaveSummary[] = [];
        const allPaymentIds: string[] = [];

        let currentBatch: Array<{ userIndex: number; admissionToken: string }> = admittedInitial.map(
          (u) => ({
            userIndex: u.userIndex,
            admissionToken: u.admissionToken!,
          }),
        );
        let waitingCursor = 0;
        let waveNumber = 0;

        while (currentBatch.length > 0) {
          waveNumber += 1;
          const waveStartedAtUtc = new Date().toISOString();
          const waveWallStart = performance.now();
          liveMetrics.set({ funnel_wave_current: waveNumber });

          let waveHoldsOk = 0;
          let waveOrdersOk = 0;
          let wavePaymentsOk = 0;
          let waveWebhooksOk = 0;
          let waveLeavesOk = 0;
          let waveErrors = 0;
          let wavePeakActive = 0;

          await runWithConcurrency(currentBatch, CONCURRENCY_CAP, async (entry) => {
            const { userIndex, admissionToken } = entry;
            const token = f.tokens[userIndex]!;
            const seatId = event.seats[userIndex]!.id;

            // 1. Hold distinct seat with valid waiting-room admission token
            const holdRes = await requestJson('POST', `/api/v1/events/${event.id}/holds`, {
              token,
              body: {
                seatIds: [seatId],
                idempotencyKey: randomUUID(),
                admissionToken,
              },
            });
            holdLatencies.push(holdRes.latencyMs);
            if (holdRes.status !== 201 || typeof holdRes.body?.id !== 'string') {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            waveHoldsOk += 1;
            liveMetrics.increment('funnel_holds_ok');
            const holdId = holdRes.body.id;

            // 2. Create order from held seat
            const orderRes = await requestJson('POST', '/api/v1/orders', {
              token,
              body: { holdId, idempotencyKey: randomUUID() },
            });
            orderLatencies.push(orderRes.latencyMs);
            if (orderRes.status !== 201 || typeof orderRes.body?.id !== 'string') {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            waveOrdersOk += 1;
            liveMetrics.increment('funnel_orders_ok');
            const orderId = orderRes.body.id;

            // 3. Create mock payment session
            const paymentRes = await requestJson('POST', '/api/v1/payments/create', {
              token,
              body: { orderId, idempotencyKey: randomUUID() },
            });
            paymentLatencies.push(paymentRes.latencyMs);
            if (paymentRes.status !== 201 || typeof paymentRes.body?.id !== 'string') {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            wavePaymentsOk += 1;
            liveMetrics.increment('funnel_payments_ok');
            const paymentId = paymentRes.body.id;
            allPaymentIds.push(paymentId);

            // 4. Deliver signed mock payment webhook
            const session = mockProvider.getSessionByPaymentId(paymentId);
            if (!session) {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            const signedWebhook = signMockEvent(
              {
                provider: 'mock',
                eventId: `mock:${paymentId}:SUCCEEDED`,
                reference: session.reference,
                orderCode: session.orderCode,
                amountVnd: session.amountVnd,
                currency: 'VND',
                status: 'SUCCEEDED',
              },
              signingKey,
            );
            const webhookRes = await requestJson('POST', '/api/v1/payments/webhook', {
              body: signedWebhook,
            });
            webhookLatencies.push(webhookRes.latencyMs);
            if (webhookRes.status !== 200 || webhookRes.body?.accepted !== true) {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            waveWebhooksOk += 1;
            liveMetrics.increment('funnel_webhooks_ok');

            // 5. Leave waiting room so queued users are admitted in turn
            const leaveRes = await requestJson('DELETE', `/api/v1/events/${event.id}/waiting-room`, {
              token,
            });
            leaveLatencies.push(leaveRes.latencyMs);
            if (leaveRes.status !== 200) {
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return;
            }
            waveLeavesOk += 1;
            liveMetrics.increment('funnel_leaves_ok');
            completedPurchases += 1;
            liveMetrics.increment('funnel_purchases_completed');
          });

          // Promote next wave from queued users in FIFO order
          const nextSlice = waitingInitial.slice(waitingCursor, waitingCursor + ADMISSION_CAPACITY);
          waitingCursor += nextSlice.length;

          const promotedBatch: Array<{ userIndex: number; admissionToken: string }> = [];
          if (nextSlice.length > 0) {
            const promoResults = await runWithConcurrency(nextSlice, CONCURRENCY_CAP, async (queued) => {
              const statusRes = await requestJson(
                'GET',
                `/api/v1/events/${event.id}/waiting-room`,
                { token: f.tokens[queued.userIndex]! },
              );
              promotionLatencies.push(statusRes.latencyMs);
              const active = typeof statusRes.body?.active === 'number' ? statusRes.body.active : 0;
              if (active > wavePeakActive) wavePeakActive = active;
              liveMetrics.setMax('funnel_peak_active_leases', active);
              if (
                statusRes.status === 200 &&
                statusRes.body?.state === 'ADMITTED' &&
                typeof statusRes.body?.admissionToken === 'string'
              ) {
                liveMetrics.increment('funnel_admissions_promoted');
                return {
                  userIndex: queued.userIndex,
                  admissionToken: statusRes.body.admissionToken,
                };
              }
              waveErrors += 1;
              errorsTotal += 1;
              liveMetrics.increment('funnel_errors_total');
              return null;
            });
            for (const item of promoResults) {
              if (item) promotedBatch.push(item);
            }
          }

          waves.push({
            wave: waveNumber,
            batchSize: currentBatch.length,
            startedAtUtc: waveStartedAtUtc,
            completedAtUtc: new Date().toISOString(),
            durationMs: roundMs(performance.now() - waveWallStart),
            promotedCount: promotedBatch.length,
            holdsOk: waveHoldsOk,
            ordersOk: waveOrdersOk,
            paymentsOk: wavePaymentsOk,
            webhooksOk: waveWebhooksOk,
            leavesOk: waveLeavesOk,
            errors: waveErrors,
            peakActiveReported: wavePeakActive,
          });
          liveMetrics.stage(2, { funnel_waves_completed: waveNumber });

          currentBatch = promotedBatch;
        }

        const checkoutWallMs = performance.now() - checkoutWallStart;
        checkoutStage = {
          startedAtUtc: checkoutStartedAtUtc,
          completedAtUtc: new Date().toISOString(),
          wallClockMs: roundMs(checkoutWallMs),
          promotionsLatency: summarizeLatencies(promotionLatencies, checkoutWallMs),
          holdLatency: summarizeLatencies(holdLatencies, checkoutWallMs),
          orderLatency: summarizeLatencies(orderLatencies, checkoutWallMs),
          paymentCreateLatency: summarizeLatencies(paymentLatencies, checkoutWallMs),
          webhookLatency: summarizeLatencies(webhookLatencies, checkoutWallMs),
          leaveLatency: summarizeLatencies(leaveLatencies, checkoutWallMs),
          waves,
        };

        check(assertions, 'Stage 2: zero funnel errors across all 2000 users', errorsTotal, 0);
        check(
          assertions,
          'Stage 2: completed exactly 2000 mock purchases',
          completedPurchases,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Stage 2: processed 20 waves of capacity 100',
          waves.length,
          TOTAL_USERS / ADMISSION_CAPACITY,
        );
        check(
          assertions,
          'Stage 2: observed peak concurrency stayed <= cap (10)',
          liveMetrics.observedPeakConcurrency <= CONCURRENCY_CAP,
          true,
        );

        // =========================================================================
        // STAGE 3: Reconcile and verify exact DB & Redis invariants (zero oversell)
        // =========================================================================
        const reconcileStartedAtUtc = new Date().toISOString();
        const reconcileWallStart = performance.now();
        liveMetrics.stage(3);

        await f.lifecycle.reconcile();

        const [
          waitingRoomSessionsDb,
          seatHoldsDb,
          paidOrdersDb,
          succeededPaymentsDb,
          webhookEventsDb,
          tickets,
          soldSeatsDb,
          soldSeatsHoldIdClearedDb,
          nonSoldSeatsDb,
          paymentSucceededAuditsDb,
          redisActiveRemaining,
          redisQueueRemaining,
        ] = await Promise.all([
          f.db.waitingRoomSession.count({ where: { eventId: event.id } }),
          f.db.seatHold.count({ where: { eventId: event.id } }),
          f.db.order.count({ where: { eventId: event.id, status: 'PAID' } }),
          f.db.payment.count({ where: { id: { in: allPaymentIds }, status: 'SUCCEEDED' } }),
          f.db.webhookEvent.count({ where: { paymentId: { in: allPaymentIds } } }),
          f.db.ticket.findMany({
            where: { eventId: event.id },
            select: { seatId: true, orderItemId: true, ownerId: true, status: true },
          }),
          f.db.seat.count({ where: { eventId: event.id, status: 'SOLD' } }),
          f.db.seat.count({ where: { eventId: event.id, status: 'SOLD', holdId: null } }),
          f.db.seat.count({ where: { eventId: event.id, status: { not: 'SOLD' } } }),
          f.db.auditLog.count({
            where: { entityId: { in: allPaymentIds }, action: 'PAYMENT_SUCCEEDED' },
          }),
          room.redis.zcard(room.keys(event.id)[1]!),
          room.redis.zcard(room.keys(event.id)[0]!),
        ]);

        const distinctTicketSeatsDb = new Set(tickets.map((t) => t.seatId)).size;
        const distinctTicketOrderItemsDb = new Set(tickets.map((t) => t.orderItemId)).size;
        const distinctTicketOwnersDb = new Set(tickets.map((t) => t.ownerId)).size;
        const validTicketsDb = tickets.filter((t) => t.status === 'VALID').length;
        const oversellCount = Math.max(0, tickets.length - distinctTicketSeatsDb) + Math.max(0, tickets.length - TOTAL_USERS);

        reconcileStage = {
          startedAtUtc: reconcileStartedAtUtc,
          completedAtUtc: new Date().toISOString(),
          durationMs: roundMs(performance.now() - reconcileWallStart),
        };

        reconciledCounts = {
          waitingRoomSessionsDb,
          seatHoldsDb,
          paidOrdersDb,
          succeededPaymentsDb,
          webhookEventsDb,
          ticketsTotalDb: tickets.length,
          validTicketsDb,
          distinctTicketSeatsDb,
          distinctTicketOrderItemsDb,
          distinctTicketOwnersDb,
          soldSeatsDb,
          soldSeatsHoldIdClearedDb,
          nonSoldSeatsDb,
          paymentSucceededAuditsDb,
          redisActiveRemaining,
          redisQueueRemaining,
          oversellCount,
        };

        liveMetrics.set({
          funnel_reconciled_tickets: tickets.length,
          funnel_reconciled_sold_seats: soldSeatsDb,
          funnel_oversell_count: oversellCount,
        });

        check(assertions, 'Reconciled DB SeatHold count === 2000', seatHoldsDb, TOTAL_USERS);
        check(assertions, 'Reconciled DB PAID Order count === 2000', paidOrdersDb, TOTAL_USERS);
        check(
          assertions,
          'Reconciled DB SUCCEEDED Payment count === 2000',
          succeededPaymentsDb,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Reconciled DB WebhookEvent count === 2000',
          webhookEventsDb,
          TOTAL_USERS,
        );
        check(assertions, 'Reconciled DB Ticket count === 2000', tickets.length, TOTAL_USERS);
        check(assertions, 'Reconciled DB VALID Ticket count === 2000', validTicketsDb, TOTAL_USERS);
        check(
          assertions,
          'Reconciled DB distinct ticket seatIds === 2000 (no oversell)',
          distinctTicketSeatsDb,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Reconciled DB distinct ticket orderItemIds === 2000',
          distinctTicketOrderItemsDb,
          TOTAL_USERS,
        );
        check(
          assertions,
          'Reconciled DB distinct ticket ownerIds === 2000 (1 per independent user)',
          distinctTicketOwnersDb,
          TOTAL_USERS,
        );
        check(assertions, 'Reconciled DB SOLD seats === 2000', soldSeatsDb, TOTAL_USERS);
        check(
          assertions,
          'Reconciled DB SOLD seats with cleared holdId === 2000',
          soldSeatsHoldIdClearedDb,
          TOTAL_USERS,
        );
        check(assertions, 'Reconciled DB non-SOLD seats === 0', nonSoldSeatsDb, 0);
        check(
          assertions,
          'Reconciled DB PAYMENT_SUCCEEDED audit rows === 2000',
          paymentSucceededAuditsDb,
          TOTAL_USERS,
        );
        check(assertions, 'Reconciled Redis active leases remaining === 0', redisActiveRemaining, 0);
        check(assertions, 'Reconciled Redis queue remaining === 0', redisQueueRemaining, 0);
        check(assertions, 'Oversell count === 0', oversellCount, 0);
      },
    );
  },
);
