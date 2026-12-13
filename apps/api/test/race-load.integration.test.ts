import type * as MockProviderModule from '../src/payments/providers/mock.provider';
import type * as PaymentProviderModule from '../src/payments/payment-provider';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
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

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const EVIDENCE_DIR = join(REPO_ROOT, 'docs', 'evidence', 'booking-2000', 'race');
const EVIDENCE_JSON_PATH = join(EVIDENCE_DIR, 'race-load-evidence.json');
const EVIDENCE_MD_PATH = join(EVIDENCE_DIR, 'race-load-evidence.md');
const LIVE_METRICS_URL = 'http://127.0.0.1:19191/metrics';

const SINGLE_SEAT_CONTENDERS = 100;
const MULTI_SEAT_USERS = 10;
const SEATS_PER_MULTI_USER = 2;
const TEST_TIMEOUT_MS = 60_000;
const HOOK_TIMEOUT_MS = 60_000;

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

interface SingleSeatRaceMetrics {
  startedAtUtc: string;
  completedAtUtc: string;
  contenders: number;
  holdStatusCounts: Record<string, number>;
  holdLatency: LatencySummary;
  winnerAccountIndex: number;
  checkout: {
    orderCreateStatus: number;
    orderCreateMs: number;
    orderTotalVnd: number;
    paymentCreateStatus: number;
    paymentCreateMs: number;
    paymentProvider: string;
    webhookConcurrentDeliveries: number;
    webhookSequentialReplays: number;
    webhookStatusCounts: Record<string, number>;
    webhookConcurrentLatency: LatencySummary;
    webhookReplayMs: number;
    winnerTicketFetchStatus: number;
    nonOwnerTicketFetchStatus: number;
    postSoldHoldAttemptStatus: number;
  };
  dbInvariants: {
    seatHoldCount: number;
    orderStatus: string;
    paymentStatus: string;
    seatStatusAfterWebhook: string;
    seatHoldIdCleared: boolean;
    seatStatusAfterReconcile: string;
    ticketCountForEvent: number;
    ticketCountForSeat: number;
    validTicketCount: number;
    webhookEventCount: number;
    paymentSucceededAuditCount: number;
  };
  assertions: AssertionRecord[];
}

interface MultiSeatMetrics {
  startedAtUtc: string;
  completedAtUtc: string;
  userCount: number;
  seatsPerUser: number;
  totalSeats: number;
  holdStatusCounts: Record<string, number>;
  holdLatency: LatencySummary;
  orderStatusCounts: Record<string, number>;
  orderLatency: LatencySummary;
  paymentCreateStatusCounts: Record<string, number>;
  paymentCreateLatency: LatencySummary;
  webhookDeliveriesTotal: number;
  webhookDeliveriesPerPayment: number;
  webhookStatusCounts: Record<string, number>;
  webhookLatency: LatencySummary;
  dbInvariants: {
    seatHoldCount: number;
    paidOrderCount: number;
    succeededPaymentCount: number;
    webhookEventCount: number;
    ticketCountForEvent: number;
    distinctTicketSeatCount: number;
    distinctTicketOrderItemCount: number;
    soldSeatCount: number;
    soldSeatHoldIdClearedCount: number;
    paymentSucceededAuditCount: number;
  };
  assertions: AssertionRecord[];
}

interface RaceLoadEvidence {
  schemaVersion: string;
  generatedAtUtc: string;
  suiteStartedAtUtc: string;
  suiteCompletedAtUtc: string;
  environment: {
    localOnlyTestDb: string;
    localOnlyRedis: string;
    paymentProviderMode: 'provider-override-mock';
    externalNetworkCalls: number;
    providerCounters: {
      createPaymentCalls: number;
      verifyWebhookCalls: number;
      getPaymentStatusCalls: number;
    };
  };
  scenarios: {
    singleSeatContention100: SingleSeatRaceMetrics | null;
    multiSeatConcurrentCheckout: MultiSeatMetrics | null;
  };
  summary: {
    allAssertionsPassed: boolean;
    totalAssertions: number;
    passedAssertions: number;
    failedAssertions: number;
  };
}

class LocalMockPaymentProvider extends PaymentProvider {
  readonly name = 'mock' as const;
  private readonly sessions = new Map<
    number,
    {
      paymentId: string;
      reference: string;
      orderCode: number;
      amountVnd: number;
      status: PaymentProviderModule.VerifiedPaymentStatus;
    }
  >();
  createPaymentCalls = 0;
  verifyWebhookCalls = 0;
  getPaymentStatusCalls = 0;

  constructor(private readonly signingKey: string) {
    super();
  }

  async createPayment(
    input: PaymentProviderModule.CreatePaymentInput,
  ): Promise<PaymentProviderModule.PaymentSession> {
    this.createPaymentCalls += 1;
    const reference = `mock:${input.paymentId}`;
    this.sessions.set(input.orderCode, {
      paymentId: input.paymentId,
      reference,
      orderCode: input.orderCode,
      amountVnd: input.amountVnd,
      status: 'PENDING',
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
    const existing = this.sessions.get(parsed.data.orderCode);
    if (existing) {
      existing.status = parsed.data.status;
    }
    return parsed.data;
  }

  async getPaymentStatus(orderCode: number): Promise<PaymentProviderModule.VerifiedPaymentEvent> {
    this.getPaymentStatusCalls += 1;
    const session = this.sessions.get(orderCode);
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

function sanitizeLocalTarget(rawUrl: string | undefined, expectedLocalHosts: string[]): string {
  const parsed = new URL(rawUrl ?? '');
  if (!expectedLocalHosts.includes(parsed.hostname)) {
    throw new Error(`Refusing non-local target host: ${parsed.hostname}`);
  }
  const dbPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
  return `${parsed.protocol}//${parsed.hostname}:${parsed.port || 'default'}${dbPath}`;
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

function renderMarkdown(evidence: RaceLoadEvidence): string {
  const lines: string[] = [];
  lines.push('# Booking Race-Load & Webhook Idempotency Evidence');
  lines.push('');
  lines.push(`- **Generated (UTC):** \`${evidence.generatedAtUtc}\``);
  lines.push(`- **Suite Window (UTC):** \`${evidence.suiteStartedAtUtc}\` -> \`${evidence.suiteCompletedAtUtc}\``);
  lines.push(`- **Local Test DB:** \`${evidence.environment.localOnlyTestDb}\``);
  lines.push(`- **Local Test Redis:** \`${evidence.environment.localOnlyRedis}\``);
  lines.push(`- **Payment Provider:** \`${evidence.environment.paymentProviderMode}\` (external calls: \`${evidence.environment.externalNetworkCalls}\`)`);
  lines.push(
    `- **Provider Invocations:** createPayment=\`${evidence.environment.providerCounters.createPaymentCalls}\`, verifyWebhook=\`${evidence.environment.providerCounters.verifyWebhookCalls}\`, getPaymentStatus=\`${evidence.environment.providerCounters.getPaymentStatusCalls}\``,
  );
  lines.push(
    `- **Overall Result:** **${evidence.summary.allAssertionsPassed ? 'PASS' : 'FAIL'}** (${evidence.summary.passedAssertions}/${evidence.summary.totalAssertions} assertions passed)`,
  );
  lines.push('');

  const s1 = evidence.scenarios.singleSeatContention100;
  if (s1) {
    lines.push('## Scenario 1: 100 Simultaneous Holds on One Seat + Winner Checkout + Webhook Double-Delivery');
    lines.push('');
    lines.push(`- **Window (UTC):** \`${s1.startedAtUtc}\` -> \`${s1.completedAtUtc}\``);
    lines.push(`- **Contenders:** ${s1.contenders} independent customer accounts`);
    lines.push(`- **Hold Status Distribution:** \`${JSON.stringify(s1.holdStatusCounts)}\``);
    lines.push(
      `- **Hold Latency (ms):** wall=${s1.holdLatency.wallClockMs}, min=${s1.holdLatency.minMs}, p50=${s1.holdLatency.p50Ms}, p95=${s1.holdLatency.p95Ms}, p99=${s1.holdLatency.p99Ms}, max=${s1.holdLatency.maxMs}`,
    );
    lines.push(`- **Winner Account Index:** \`${s1.winnerAccountIndex}\``);
    lines.push(
      `- **Checkout:** orderStatus=\`${s1.checkout.orderCreateStatus}\` (${s1.checkout.orderCreateMs} ms, ${s1.checkout.orderTotalVnd} VND), paymentStatus=\`${s1.checkout.paymentCreateStatus}\` (${s1.checkout.paymentCreateMs} ms, provider=\`${s1.checkout.paymentProvider}\`)`,
    );
    lines.push(
      `- **Webhook Idempotency:** concurrent=${s1.checkout.webhookConcurrentDeliveries}, replay=${s1.checkout.webhookSequentialReplays}, statuses=\`${JSON.stringify(s1.checkout.webhookStatusCounts)}\`, concurrentWall=${s1.checkout.webhookConcurrentLatency.wallClockMs} ms, replay=${s1.checkout.webhookReplayMs} ms`,
    );
    lines.push('');
    lines.push('### DB Invariants (Scenario 1)');
    lines.push('');
    lines.push('| Invariant | Actual |');
    lines.push('| --- | --- |');
    lines.push(`| Seat holds for event | \`${s1.dbInvariants.seatHoldCount}\` |`);
    lines.push(`| Order status | \`${s1.dbInvariants.orderStatus}\` |`);
    lines.push(`| Payment status | \`${s1.dbInvariants.paymentStatus}\` |`);
    lines.push(`| Seat status (after webhook / after reconcile) | \`${s1.dbInvariants.seatStatusAfterWebhook}\` / \`${s1.dbInvariants.seatStatusAfterReconcile}\` |`);
    lines.push(`| Seat holdId cleared | \`${s1.dbInvariants.seatHoldIdCleared}\` |`);
    lines.push(`| Tickets for event / for seat / VALID | \`${s1.dbInvariants.ticketCountForEvent}\` / \`${s1.dbInvariants.ticketCountForSeat}\` / \`${s1.dbInvariants.validTicketCount}\` |`);
    lines.push(`| WebhookEvent rows | \`${s1.dbInvariants.webhookEventCount}\` |`);
    lines.push(`| PAYMENT_SUCCEEDED audit rows | \`${s1.dbInvariants.paymentSucceededAuditCount}\` |`);
    lines.push('');
    lines.push('### Assertions (Scenario 1)');
    lines.push('');
    lines.push('| Assertion | Expected | Actual | Result |');
    lines.push('| --- | --- | --- | --- |');
    for (const a of s1.assertions) {
      lines.push(`| ${a.name} | \`${a.expected}\` | \`${a.actual}\` | ${a.passed ? 'PASS' : 'FAIL'} |`);
    }
    lines.push('');
  }

  const s2 = evidence.scenarios.multiSeatConcurrentCheckout;
  if (s2) {
    lines.push('## Scenario 2: Multi-Seat Concurrent Successful Users + Webhook Double-Delivery');
    lines.push('');
    lines.push(`- **Window (UTC):** \`${s2.startedAtUtc}\` -> \`${s2.completedAtUtc}\``);
    lines.push(`- **Workload:** ${s2.userCount} independent customer accounts x ${s2.seatsPerUser} seats = ${s2.totalSeats} seats`);
    lines.push(
      `- **Hold Phase:** statuses=\`${JSON.stringify(s2.holdStatusCounts)}\`, wall=${s2.holdLatency.wallClockMs} ms, p95=${s2.holdLatency.p95Ms} ms`,
    );
    lines.push(
      `- **Order Phase:** statuses=\`${JSON.stringify(s2.orderStatusCounts)}\`, wall=${s2.orderLatency.wallClockMs} ms, p95=${s2.orderLatency.p95Ms} ms`,
    );
    lines.push(
      `- **Payment Create Phase:** statuses=\`${JSON.stringify(s2.paymentCreateStatusCounts)}\`, wall=${s2.paymentCreateLatency.wallClockMs} ms, p95=${s2.paymentCreateLatency.p95Ms} ms`,
    );
    lines.push(
      `- **Webhook Double-Delivery Phase:** deliveries=${s2.webhookDeliveriesTotal} (${s2.webhookDeliveriesPerPayment}/payment), statuses=\`${JSON.stringify(s2.webhookStatusCounts)}\`, wall=${s2.webhookLatency.wallClockMs} ms, p95=${s2.webhookLatency.p95Ms} ms`,
    );
    lines.push('');
    lines.push('### DB Invariants (Scenario 2)');
    lines.push('');
    lines.push('| Invariant | Actual |');
    lines.push('| --- | --- |');
    lines.push(`| Seat holds for event | \`${s2.dbInvariants.seatHoldCount}\` |`);
    lines.push(`| PAID orders | \`${s2.dbInvariants.paidOrderCount}\` |`);
    lines.push(`| SUCCEEDED payments | \`${s2.dbInvariants.succeededPaymentCount}\` |`);
    lines.push(`| WebhookEvent rows (deduped) | \`${s2.dbInvariants.webhookEventCount}\` |`);
    lines.push(`| Tickets total / distinct seats / distinct orderItems | \`${s2.dbInvariants.ticketCountForEvent}\` / \`${s2.dbInvariants.distinctTicketSeatCount}\` / \`${s2.dbInvariants.distinctTicketOrderItemCount}\` |`);
    lines.push(`| SOLD seats / holdId cleared | \`${s2.dbInvariants.soldSeatCount}\` / \`${s2.dbInvariants.soldSeatHoldIdClearedCount}\` |`);
    lines.push(`| PAYMENT_SUCCEEDED audit rows | \`${s2.dbInvariants.paymentSucceededAuditCount}\` |`);
    lines.push('');
    lines.push('### Assertions (Scenario 2)');
    lines.push('');
    lines.push('| Assertion | Expected | Actual | Result |');
    lines.push('| --- | --- | --- | --- |');
    for (const a of s2.assertions) {
      lines.push(`| ${a.name} | \`${a.expected}\` | \`${a.actual}\` | ${a.passed ? 'PASS' : 'FAIL'} |`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

class LiveRaceMetricsReporter {
  private readonly startedAtMs = performance.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight = 0;
  private peakInflight = 0;
  private readonly values: Record<string, number> = {
    race_stage: 0,
    race_done: 0,
    race_elapsed_ms: 0,
    race_contenders_total: SINGLE_SEAT_CONTENDERS,
    race_multi_users_total: MULTI_SEAT_USERS,
    race_multi_seats_total: MULTI_SEAT_USERS * SEATS_PER_MULTI_USER,
    race_inflight_requests: 0,
    race_peak_inflight_requests: 0,
    race_single_hold_attempts: 0,
    race_single_hold_winners: 0,
    race_single_hold_conflicts: 0,
    race_single_hold_errors: 0,
    race_single_hold_wall_ms: 0,
    race_single_hold_p95_ms: 0,
    race_single_order_created: 0,
    race_single_payment_created: 0,
    race_single_webhook_deliveries: 0,
    race_single_webhook_ok: 0,
    race_single_tickets_issued: 0,
    race_single_duplicate_tickets: 0,
    race_multi_holds_ok: 0,
    race_multi_orders_ok: 0,
    race_multi_payments_ok: 0,
    race_multi_webhook_deliveries: 0,
    race_multi_webhook_ok: 0,
    race_multi_tickets_issued: 0,
    race_multi_duplicate_tickets: 0,
    race_total_holds_ok: 0,
    race_total_holds_conflict: 0,
    race_total_orders_paid: 0,
    race_total_payments_succeeded: 0,
    race_total_webhook_deliveries: 0,
    race_total_webhook_events_db: 0,
    race_total_tickets_issued: 0,
    race_total_duplicate_tickets: 0,
    race_assertions_total: 0,
    race_assertions_passed: 0,
    race_assertions_failed: 0,
  };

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
    if (this.inflight > this.peakInflight) {
      this.peakInflight = this.inflight;
    }
    this.values.race_inflight_requests = this.inflight;
    this.values.race_peak_inflight_requests = this.peakInflight;
  }

  endRequest() {
    this.inflight = Math.max(0, this.inflight - 1);
    this.values.race_inflight_requests = this.inflight;
  }

  set(patch: Record<string, number>) {
    for (const [key, value] of Object.entries(patch)) {
      if (key.startsWith('race_') && typeof value === 'number' && Number.isFinite(value)) {
        this.values[key] = value;
      }
    }
    this.values.race_elapsed_ms = roundMs(performance.now() - this.startedAtMs);
  }

  increment(key: string, delta = 1) {
    if (!key.startsWith('race_') || !Number.isFinite(delta)) return;
    this.values[key] = (this.values[key] ?? 0) + delta;
  }

  stage(stageNumber: number, patch: Record<string, number> = {}) {
    this.set({ ...patch, race_stage: stageNumber });
    void this.push();
  }

  async stopAndFlush(patch: Record<string, number> = {}) {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.set({ ...patch, race_done: 1 });
    await this.push();
  }

  private async push() {
    this.values.race_elapsed_ms = roundMs(performance.now() - this.startedAtMs);
    const payload: Record<string, number> = {};
    for (const [key, value] of Object.entries(this.values)) {
      if (key.startsWith('race_') && typeof value === 'number' && Number.isFinite(value)) {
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

describe.skipIf(process.env.TIXFLOW_PERF !== '1')(
  'Isolated race-load booking, mock checkout, and webhook double-delivery idempotency',
  () => {
  const signingKey = `${randomUUID()}${randomUUID()}`;
  const mockProvider = new LocalMockPaymentProvider(signingKey);
  const liveMetrics = new LiveRaceMetricsReporter();
  const suiteStartedAtUtc = new Date().toISOString();

  let f: Awaited<ReturnType<typeof bookingFixture>>;
  let localOnlyTestDb = '';
  let localOnlyRedis = '';
  let singleSeatMetrics: SingleSeatRaceMetrics | null = null;
  let multiSeatMetrics: MultiSeatMetrics | null = null;

  beforeAll(async () => {
    liveMetrics.start();
    localOnlyTestDb = sanitizeLocalTarget(process.env.DATABASE_URL, ['127.0.0.1', 'localhost']);
    localOnlyRedis = sanitizeLocalTarget(process.env.REDIS_URL, ['127.0.0.1', 'localhost']);
    f = await bookingFixture(SINGLE_SEAT_CONTENDERS, mockProvider);
    liveMetrics.stage(1);
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    const suiteCompletedAtUtc = new Date().toISOString();
    const allAssertions = [
      ...(singleSeatMetrics?.assertions ?? []),
      ...(multiSeatMetrics?.assertions ?? []),
    ];
    const passedAssertions = allAssertions.filter((a) => a.passed).length;
    const failedAssertions = allAssertions.length - passedAssertions;

    const evidence: RaceLoadEvidence = {
      schemaVersion: '1.0.0',
      generatedAtUtc: suiteCompletedAtUtc,
      suiteStartedAtUtc,
      suiteCompletedAtUtc,
      environment: {
        localOnlyTestDb,
        localOnlyRedis,
        paymentProviderMode: 'provider-override-mock',
        externalNetworkCalls: 0,
        providerCounters: {
          createPaymentCalls: mockProvider.createPaymentCalls,
          verifyWebhookCalls: mockProvider.verifyWebhookCalls,
          getPaymentStatusCalls: mockProvider.getPaymentStatusCalls,
        },
      },
      scenarios: {
        singleSeatContention100: singleSeatMetrics,
        multiSeatConcurrentCheckout: multiSeatMetrics,
      },
      summary: {
        allAssertionsPassed: allAssertions.length > 0 && failedAssertions === 0,
        totalAssertions: allAssertions.length,
        passedAssertions,
        failedAssertions,
      },
    };

    try {
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeFileSync(EVIDENCE_JSON_PATH, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
      writeFileSync(EVIDENCE_MD_PATH, `${renderMarkdown(evidence)}\n`, 'utf8');
    } finally {
      await liveMetrics.stopAndFlush({
        race_stage: 8,
        race_assertions_total: allAssertions.length,
        race_assertions_passed: passedAssertions,
        race_assertions_failed: failedAssertions,
      });
      await f?.close();
    }
  }, HOOK_TIMEOUT_MS);

  it(
    'enforces single winner among 100 simultaneous holds and idempotent mock checkout + webhook double-delivery',
    { timeout: TEST_TIMEOUT_MS },
    async () => {
      const startedAtUtc = new Date().toISOString();
      const assertions: AssertionRecord[] = [];

      const event = await f.event(1);
      const seat = event.seats[0]!;

      liveMetrics.stage(1);
      const holdWallStart = performance.now();
      const holdResults = await Promise.all(
        Array.from({ length: SINGLE_SEAT_CONTENDERS }, async (_, userIndex) => {
          liveMetrics.beginRequest();
          const reqStart = performance.now();
          try {
            const res = await f.hold(event.id, [seat.id], userIndex, randomUUID());
            const durationMs = performance.now() - reqStart;
            liveMetrics.increment('race_single_hold_attempts');
            if (res.status === 201) {
              liveMetrics.increment('race_single_hold_winners');
              liveMetrics.increment('race_total_holds_ok');
            } else if (res.status === 409) {
              liveMetrics.increment('race_single_hold_conflicts');
              liveMetrics.increment('race_total_holds_conflict');
            } else {
              liveMetrics.increment('race_single_hold_errors');
            }
            return { userIndex, res, durationMs };
          } finally {
            liveMetrics.endRequest();
          }
        }),
      );
      const holdWallClockMs = performance.now() - holdWallStart;
      const singleHoldLatency = summarizeLatencies(
        holdResults.map((r) => r.durationMs),
        holdWallClockMs,
      );
      liveMetrics.stage(2, {
        race_single_hold_wall_ms: singleHoldLatency.wallClockMs,
        race_single_hold_p95_ms: singleHoldLatency.p95Ms,
      });

      const winners = holdResults.filter((item) => item.res.status === 201);
      const conflicts = holdResults.filter((item) => item.res.status === 409);
      const unexpectedHoldStatuses = holdResults.filter(
        (item) => item.res.status !== 201 && item.res.status !== 409,
      );

      check(assertions, '100-way hold: exactly 1 winner (HTTP 201)', winners.length, 1);
      check(assertions, '100-way hold: exactly 99 conflicts (HTTP 409)', conflicts.length, 99);
      check(assertions, '100-way hold: zero unexpected status codes', unexpectedHoldStatuses.length, 0);

      const winner = winners[0]!;
      const winnerHoldId: string = winner.res.body.id;
      const winnerUserId = f.ids[winner.userIndex]!;
      const loserUserIndex = (winner.userIndex + 1) % SINGLE_SEAT_CONTENDERS;

      const seatHoldCount = await f.db.seatHold.count({ where: { eventId: event.id } });
      const heldSeat = await f.db.seat.findUniqueOrThrow({ where: { id: seat.id } });
      check(assertions, 'DB seatHold count after race === 1', seatHoldCount, 1);
      check(assertions, 'DB seat status after race === HELD', heldSeat.status, 'HELD');
      check(assertions, 'DB seat holdId matches winner hold', heldSeat.holdId === winnerHoldId, true);

      // Step 2: Winner creates order from winning hold
      const orderStart = performance.now();
      liveMetrics.beginRequest();
      let orderRes;
      try {
        orderRes = await f
          .http()
          .post('/api/v1/orders')
          .set(f.headers(winner.userIndex))
          .send({ holdId: winnerHoldId, idempotencyKey: randomUUID() });
      } finally {
        liveMetrics.endRequest();
      }
      const orderCreateMs = roundMs(performance.now() - orderStart);
      check(assertions, 'Winner order creation returns HTTP 201', orderRes.status, 201);
      const orderId: string = orderRes.body.id;
      const orderTotalVnd: number = orderRes.body.totalVnd;
      check(assertions, 'Winner order totalVnd === 1200000', orderTotalVnd, 1_200_000);
      liveMetrics.set({ race_single_order_created: 1 });

      // Step 3: Winner creates mock payment session (provider override, zero external calls)
      const paymentStart = performance.now();
      liveMetrics.beginRequest();
      let paymentRes;
      try {
        paymentRes = await f
          .http()
          .post('/api/v1/payments/create')
          .set(f.headers(winner.userIndex))
          .send({ orderId, idempotencyKey: randomUUID() });
      } finally {
        liveMetrics.endRequest();
      }
      const paymentCreateMs = roundMs(performance.now() - paymentStart);
      check(assertions, 'Mock payment creation returns HTTP 201', paymentRes.status, 201);
      check(assertions, 'Payment provider is mock', paymentRes.body.provider, 'mock');
      check(assertions, 'Payment initial status is PENDING', paymentRes.body.status, 'PENDING');
      liveMetrics.stage(3, { race_single_payment_created: 1 });

      const paymentId: string = paymentRes.body.id;
      const paymentRow = await f.db.payment.findUniqueOrThrow({ where: { id: paymentId } });

      // Step 4: Signed mock webhook double-delivery (2 simultaneous + 1 sequential replay)
      const signedWebhook = signMockEvent(
        {
          provider: 'mock',
          eventId: `mock:${paymentId}:SUCCEEDED`,
          reference: paymentRow.providerReference,
          orderCode: Number(paymentRow.providerOrderCode),
          amountVnd: paymentRow.amountVnd,
          currency: 'VND',
          status: 'SUCCEEDED',
        },
        signingKey,
      );

      const webhookConcurrentStart = performance.now();
      const concurrentWebhooks = await Promise.all(
        [0, 1].map(async () => {
          liveMetrics.beginRequest();
          const reqStart = performance.now();
          try {
            const res = await f.http().post('/api/v1/payments/webhook').send(signedWebhook);
            liveMetrics.increment('race_single_webhook_deliveries');
            liveMetrics.increment('race_total_webhook_deliveries');
            if (res.status === 200) liveMetrics.increment('race_single_webhook_ok');
            return { res, durationMs: performance.now() - reqStart };
          } finally {
            liveMetrics.endRequest();
          }
        }),
      );
      const webhookConcurrentWallMs = performance.now() - webhookConcurrentStart;

      const replayStart = performance.now();
      liveMetrics.beginRequest();
      let replayWebhook;
      try {
        replayWebhook = await f.http().post('/api/v1/payments/webhook').send(signedWebhook);
      } finally {
        liveMetrics.endRequest();
      }
      const webhookReplayMs = roundMs(performance.now() - replayStart);
      liveMetrics.increment('race_single_webhook_deliveries');
      liveMetrics.increment('race_total_webhook_deliveries');
      if (replayWebhook.status === 200) liveMetrics.increment('race_single_webhook_ok');

      const allWebhookStatuses = [
        ...concurrentWebhooks.map((w) => w.res.status),
        replayWebhook.status,
      ];
      check(
        assertions,
        'All 3 duplicate webhook deliveries return HTTP 200',
        allWebhookStatuses.every((status) => status === 200),
        true,
      );

      // Step 5: Verify DB invariants (no duplicate tickets, single webhookEvent, single audit, SOLD seat)
      const [
        finalOrder,
        finalPayment,
        seatAfterWebhook,
        ticketCountForEvent,
        ticketCountForSeat,
        validTicketCount,
        webhookEventCount,
        paymentSucceededAuditCount,
        issuedTicket,
      ] = await Promise.all([
        f.db.order.findUniqueOrThrow({ where: { id: orderId } }),
        f.db.payment.findUniqueOrThrow({ where: { id: paymentId } }),
        f.db.seat.findUniqueOrThrow({ where: { id: seat.id } }),
        f.db.ticket.count({ where: { eventId: event.id } }),
        f.db.ticket.count({ where: { seatId: seat.id } }),
        f.db.ticket.count({ where: { eventId: event.id, status: 'VALID' } }),
        f.db.webhookEvent.count({ where: { paymentId } }),
        f.db.auditLog.count({ where: { entityId: paymentId, action: 'PAYMENT_SUCCEEDED' } }),
        f.db.ticket.findFirstOrThrow({ where: { eventId: event.id } }),
      ]);

      await f.lifecycle.reconcile();
      const seatAfterReconcile = await f.db.seat.findUniqueOrThrow({ where: { id: seat.id } });

      check(assertions, 'Order transitions to PAID', finalOrder.status, 'PAID');
      check(assertions, 'Payment transitions to SUCCEEDED', finalPayment.status, 'SUCCEEDED');
      check(assertions, 'Seat transitions to SOLD', seatAfterWebhook.status, 'SOLD');
      check(assertions, 'Seat holdId is cleared after sale', seatAfterWebhook.holdId === null, true);
      check(assertions, 'Seat remains SOLD after lifecycle reconcile', seatAfterReconcile.status, 'SOLD');
      check(assertions, 'DB has exactly 1 ticket for event (no duplicates)', ticketCountForEvent, 1);
      check(assertions, 'DB has exactly 1 ticket for seat (no duplicates)', ticketCountForSeat, 1);
      check(assertions, 'Issued ticket is VALID', validTicketCount, 1);
      check(assertions, 'Issued ticket belongs to race winner', issuedTicket.ownerId === winnerUserId, true);
      check(assertions, 'DB recorded exactly 1 WebhookEvent despite 3 deliveries', webhookEventCount, 1);
      check(assertions, 'DB recorded exactly 1 PAYMENT_SUCCEEDED audit log', paymentSucceededAuditCount, 1);

      // Step 6: Verify API ownership & SOLD seat protection
      const winnerTicketRes = await f
        .http()
        .get(`/api/v1/tickets/${issuedTicket.id}`)
        .set(f.headers(winner.userIndex));
      const nonOwnerTicketRes = await f
        .http()
        .get(`/api/v1/tickets/${issuedTicket.id}`)
        .set(f.headers(loserUserIndex));
      const postSoldHoldRes = await f.hold(event.id, [seat.id], loserUserIndex, randomUUID());

      check(assertions, 'Winner can fetch own ticket (HTTP 200)', winnerTicketRes.status, 200);
      check(assertions, 'Non-owner cannot fetch winner ticket (HTTP 403)', nonOwnerTicketRes.status, 403);
      check(assertions, 'Hold attempt on SOLD seat returns HTTP 409', postSoldHoldRes.status, 409);

      liveMetrics.stage(4, {
        race_single_tickets_issued: ticketCountForEvent,
        race_single_duplicate_tickets: Math.max(0, ticketCountForEvent - 1),
        race_total_orders_paid: finalOrder.status === 'PAID' ? 1 : 0,
        race_total_payments_succeeded: finalPayment.status === 'SUCCEEDED' ? 1 : 0,
        race_total_webhook_events_db: webhookEventCount,
        race_total_tickets_issued: ticketCountForEvent,
        race_total_duplicate_tickets: Math.max(0, ticketCountForEvent - 1),
      });

      singleSeatMetrics = {
        startedAtUtc,
        completedAtUtc: new Date().toISOString(),
        contenders: SINGLE_SEAT_CONTENDERS,
        holdStatusCounts: countStatuses(holdResults.map((r) => r.res.status)),
        holdLatency: singleHoldLatency,
        winnerAccountIndex: winner.userIndex,
        checkout: {
          orderCreateStatus: orderRes.status,
          orderCreateMs,
          orderTotalVnd,
          paymentCreateStatus: paymentRes.status,
          paymentCreateMs,
          paymentProvider: String(paymentRes.body.provider),
          webhookConcurrentDeliveries: concurrentWebhooks.length,
          webhookSequentialReplays: 1,
          webhookStatusCounts: countStatuses(allWebhookStatuses),
          webhookConcurrentLatency: summarizeLatencies(
            concurrentWebhooks.map((w) => w.durationMs),
            webhookConcurrentWallMs,
          ),
          webhookReplayMs,
          winnerTicketFetchStatus: winnerTicketRes.status,
          nonOwnerTicketFetchStatus: nonOwnerTicketRes.status,
          postSoldHoldAttemptStatus: postSoldHoldRes.status,
        },
        dbInvariants: {
          seatHoldCount,
          orderStatus: finalOrder.status,
          paymentStatus: finalPayment.status,
          seatStatusAfterWebhook: seatAfterWebhook.status,
          seatHoldIdCleared: seatAfterWebhook.holdId === null,
          seatStatusAfterReconcile: seatAfterReconcile.status,
          ticketCountForEvent,
          ticketCountForSeat,
          validTicketCount,
          webhookEventCount,
          paymentSucceededAuditCount,
        },
        assertions,
      };
    },
  );

  it(
    'completes concurrent multi-seat checkouts for independent users with webhook double-delivery and zero duplicate tickets',
    { timeout: TEST_TIMEOUT_MS },
    async () => {
      const startedAtUtc = new Date().toISOString();
      const assertions: AssertionRecord[] = [];
      const totalSeats = MULTI_SEAT_USERS * SEATS_PER_MULTI_USER;

      const event = await f.event(totalSeats);

      // Phase 1: 10 independent users concurrently hold 2 disjoint seats each
      liveMetrics.stage(5);
      const holdWallStart = performance.now();
      const holdResults = await Promise.all(
        Array.from({ length: MULTI_SEAT_USERS }, async (_, userIndex) => {
          const seatIds = event.seats
            .slice(userIndex * SEATS_PER_MULTI_USER, (userIndex + 1) * SEATS_PER_MULTI_USER)
            .map((s) => s.id);
          liveMetrics.beginRequest();
          const reqStart = performance.now();
          try {
            const res = await f.hold(event.id, seatIds, userIndex, randomUUID());
            if (res.status === 201) {
              liveMetrics.increment('race_multi_holds_ok');
              liveMetrics.increment('race_total_holds_ok');
            }
            return { userIndex, seatIds, res, durationMs: performance.now() - reqStart };
          } finally {
            liveMetrics.endRequest();
          }
        }),
      );
      const holdWallMs = performance.now() - holdWallStart;

      check(
        assertions,
        'All 10 multi-seat holds succeed (HTTP 201)',
        holdResults.filter((r) => r.res.status === 201).length,
        MULTI_SEAT_USERS,
      );

      // Phase 2: All 10 users concurrently create orders
      liveMetrics.stage(6);
      const orderWallStart = performance.now();
      const orderResults = await Promise.all(
        holdResults.map(async (h) => {
          liveMetrics.beginRequest();
          const reqStart = performance.now();
          try {
            const res = await f
              .http()
              .post('/api/v1/orders')
              .set(f.headers(h.userIndex))
              .send({ holdId: h.res.body.id, idempotencyKey: randomUUID() });
            if (res.status === 201) liveMetrics.increment('race_multi_orders_ok');
            return { userIndex: h.userIndex, res, durationMs: performance.now() - reqStart };
          } finally {
            liveMetrics.endRequest();
          }
        }),
      );
      const orderWallMs = performance.now() - orderWallStart;

      check(
        assertions,
        'All 10 multi-seat orders succeed (HTTP 201)',
        orderResults.filter((r) => r.res.status === 201).length,
        MULTI_SEAT_USERS,
      );
      check(
        assertions,
        'All 10 multi-seat orders priced at 2400000 VND',
        orderResults.every((r) => r.res.body.totalVnd === 2_400_000),
        true,
      );

      // Phase 3: All 10 users concurrently create mock payment sessions
      const paymentWallStart = performance.now();
      const paymentResults = await Promise.all(
        orderResults.map(async (o) => {
          liveMetrics.beginRequest();
          const reqStart = performance.now();
          try {
            const res = await f
              .http()
              .post('/api/v1/payments/create')
              .set(f.headers(o.userIndex))
              .send({ orderId: o.res.body.id, idempotencyKey: randomUUID() });
            if (res.status === 201) liveMetrics.increment('race_multi_payments_ok');
            return { userIndex: o.userIndex, res, durationMs: performance.now() - reqStart };
          } finally {
            liveMetrics.endRequest();
          }
        }),
      );
      const paymentWallMs = performance.now() - paymentWallStart;

      check(
        assertions,
        'All 10 mock payment creations succeed (HTTP 201)',
        paymentResults.filter((r) => r.res.status === 201).length,
        MULTI_SEAT_USERS,
      );

      const paymentIds = paymentResults.map((p) => p.res.body.id as string);
      const paymentRows = await f.db.payment.findMany({ where: { id: { in: paymentIds } } });

      // Phase 4: Concurrent double-delivery webhooks (2 identical signed deliveries per payment = 20 total)
      liveMetrics.stage(7);
      const signedWebhooks = paymentRows.map((row) =>
        signMockEvent(
          {
            provider: 'mock',
            eventId: `mock:${row.id}:SUCCEEDED`,
            reference: row.providerReference,
            orderCode: Number(row.providerOrderCode),
            amountVnd: row.amountVnd,
            currency: 'VND',
            status: 'SUCCEEDED',
          },
          signingKey,
        ),
      );

      const webhookWallStart = performance.now();
      const webhookResults = await Promise.all(
        signedWebhooks.flatMap((payload) =>
          [0, 1].map(async () => {
            liveMetrics.beginRequest();
            const reqStart = performance.now();
            try {
              const res = await f.http().post('/api/v1/payments/webhook').send(payload);
              liveMetrics.increment('race_multi_webhook_deliveries');
              liveMetrics.increment('race_total_webhook_deliveries');
              if (res.status === 200) liveMetrics.increment('race_multi_webhook_ok');
              return { res, durationMs: performance.now() - reqStart };
            } finally {
              liveMetrics.endRequest();
            }
          }),
        ),
      );
      const webhookWallMs = performance.now() - webhookWallStart;

      check(
        assertions,
        'All 20 duplicate multi-seat webhook deliveries return HTTP 200',
        webhookResults.filter((r) => r.res.status === 200).length,
        MULTI_SEAT_USERS * 2,
      );

      // Phase 5: Verify DB invariants
      const [
        seatHoldCount,
        paidOrderCount,
        succeededPaymentCount,
        webhookEventCount,
        tickets,
        soldSeatCount,
        soldSeatHoldIdClearedCount,
        paymentSucceededAuditCount,
      ] = await Promise.all([
        f.db.seatHold.count({ where: { eventId: event.id } }),
        f.db.order.count({ where: { eventId: event.id, status: 'PAID' } }),
        f.db.payment.count({ where: { id: { in: paymentIds }, status: 'SUCCEEDED' } }),
        f.db.webhookEvent.count({ where: { paymentId: { in: paymentIds } } }),
        f.db.ticket.findMany({
          where: { eventId: event.id },
          select: { seatId: true, orderItemId: true, status: true },
        }),
        f.db.seat.count({ where: { eventId: event.id, status: 'SOLD' } }),
        f.db.seat.count({ where: { eventId: event.id, status: 'SOLD', holdId: null } }),
        f.db.auditLog.count({
          where: { entityId: { in: paymentIds }, action: 'PAYMENT_SUCCEEDED' },
        }),
      ]);

      const distinctTicketSeatCount = new Set(tickets.map((t) => t.seatId)).size;
      const distinctTicketOrderItemCount = new Set(tickets.map((t) => t.orderItemId)).size;

      check(assertions, 'Multi-seat DB seatHold count === 10', seatHoldCount, MULTI_SEAT_USERS);
      check(assertions, 'Multi-seat DB PAID orders === 10', paidOrderCount, MULTI_SEAT_USERS);
      check(
        assertions,
        'Multi-seat DB SUCCEEDED payments === 10',
        succeededPaymentCount,
        MULTI_SEAT_USERS,
      );
      check(
        assertions,
        'Multi-seat DB WebhookEvent rows === 10 (deduped from 20)',
        webhookEventCount,
        MULTI_SEAT_USERS,
      );
      check(assertions, 'Multi-seat DB ticket count === 20', tickets.length, totalSeats);
      check(
        assertions,
        'Multi-seat DB distinct ticket seatIds === 20 (zero duplicates)',
        distinctTicketSeatCount,
        totalSeats,
      );
      check(
        assertions,
        'Multi-seat DB distinct ticket orderItemIds === 20 (zero duplicates)',
        distinctTicketOrderItemCount,
        totalSeats,
      );
      check(assertions, 'Multi-seat DB SOLD seats === 20', soldSeatCount, totalSeats);
      check(
        assertions,
        'Multi-seat DB SOLD seats with cleared holdId === 20',
        soldSeatHoldIdClearedCount,
        totalSeats,
      );
      check(
        assertions,
        'Multi-seat DB PAYMENT_SUCCEEDED audit rows === 10',
        paymentSucceededAuditCount,
        MULTI_SEAT_USERS,
      );

      const multiDuplicateTickets = Math.max(0, tickets.length - distinctTicketSeatCount);
      liveMetrics.set({
        race_multi_tickets_issued: tickets.length,
        race_multi_duplicate_tickets: multiDuplicateTickets,
        race_total_orders_paid:
          (singleSeatMetrics?.dbInvariants.orderStatus === 'PAID' ? 1 : 0) + paidOrderCount,
        race_total_payments_succeeded:
          (singleSeatMetrics?.dbInvariants.paymentStatus === 'SUCCEEDED' ? 1 : 0) +
          succeededPaymentCount,
        race_total_webhook_events_db:
          (singleSeatMetrics?.dbInvariants.webhookEventCount ?? 0) + webhookEventCount,
        race_total_tickets_issued:
          (singleSeatMetrics?.dbInvariants.ticketCountForEvent ?? 0) + tickets.length,
        race_total_duplicate_tickets:
          Math.max(0, (singleSeatMetrics?.dbInvariants.ticketCountForEvent ?? 0) - 1) +
          multiDuplicateTickets,
      });

      multiSeatMetrics = {
        startedAtUtc,
        completedAtUtc: new Date().toISOString(),
        userCount: MULTI_SEAT_USERS,
        seatsPerUser: SEATS_PER_MULTI_USER,
        totalSeats,
        holdStatusCounts: countStatuses(holdResults.map((r) => r.res.status)),
        holdLatency: summarizeLatencies(
          holdResults.map((r) => r.durationMs),
          holdWallMs,
        ),
        orderStatusCounts: countStatuses(orderResults.map((r) => r.res.status)),
        orderLatency: summarizeLatencies(
          orderResults.map((r) => r.durationMs),
          orderWallMs,
        ),
        paymentCreateStatusCounts: countStatuses(paymentResults.map((r) => r.res.status)),
        paymentCreateLatency: summarizeLatencies(
          paymentResults.map((r) => r.durationMs),
          paymentWallMs,
        ),
        webhookDeliveriesTotal: webhookResults.length,
        webhookDeliveriesPerPayment: 2,
        webhookStatusCounts: countStatuses(webhookResults.map((r) => r.res.status)),
        webhookLatency: summarizeLatencies(
          webhookResults.map((r) => r.durationMs),
          webhookWallMs,
        ),
        dbInvariants: {
          seatHoldCount,
          paidOrderCount,
          succeededPaymentCount,
          webhookEventCount,
          ticketCountForEvent: tickets.length,
          distinctTicketSeatCount,
          distinctTicketOrderItemCount,
          soldSeatCount,
          soldSeatHoldIdClearedCount,
          paymentSucceededAuditCount,
        },
        assertions,
      };
    },
  );
});
