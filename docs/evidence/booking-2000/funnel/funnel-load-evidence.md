# End-to-End 2,000-User Booking Funnel Load Evidence (Local Isolated)

- **Generated (UTC):** `2026-12-13T03:26:59.315Z`
- **Suite Window (UTC):** `2026-12-13T03:25:29.605Z` -> `2026-12-13T03:26:59.315Z` (89713.53 ms)
- **Local Test DB:** `postgresql://127.0.0.1:55432/tixflow_test`
- **Local Test Redis:** `redis://127.0.0.1:56379`
- **HTTP Origin:** `http://127.0.0.1:33107`
- **Storage Free at Start:** `113.9 MiB`
- **Payment Provider:** `provider-override-mock` (external calls: `0`, createPayment=`2000`, verifyWebhook=`2000`)
- **Throttler Override:** Test-only in-process `ThrottlerStorage.increment` override strictly guarded to `NODE_ENV=test` + loopback + isolated local DB/Redis (intercepted=`13900`, restored=`true`, productionLimitsModified=`false`).
- **Overall Result:** **PASS** (28/28 assertions passed)

## Workload Summary

| Metric | Value |
| --- | --- |
| Total Independent Users | `2000` |
| Waiting Room Capacity | `100` |
| Configured Concurrency Cap | `10` |
| Observed Peak Concurrency | `10` |
| Waves Processed | `20` |
| Completed Mock Purchases | `2000 / 2000` |
| Errors Total | `0` |

## Stage 1: Waiting Room Join (2,000 Independent Sessions)

- **Window (UTC):** `2026-12-13T03:25:31.569Z` -> `2026-12-13T03:25:37.944Z`
- **HTTP Status Counts:** `{"201":2000}`
- **Initial Split:** ADMITTED=`100`, WAITING=`1900`, maxReportedActive=`100`
- **Latency (ms):** wall=6373.54, min=13.25, p50=29.75, p95=44.62, p99=52.45, max=158.47

## Stage 2: Wave-by-Wave Admitted Checkout Funnel

- **Window (UTC):** `2026-12-13T03:25:37.952Z` -> `2026-12-13T03:26:58.490Z` (wall=80538.02 ms)

| Step | Count | Min (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| Waiting-room promotion poll | 1900 | 7.81 | 20.7 | 34.69 | 51 | 59.64 |
| Seat hold | 2000 | 34.99 | 78.7 | 149.14 | 196.38 | 299.68 |
| Order create | 2000 | 22.77 | 69.33 | 108.92 | 133.44 | 183.65 |
| Mock payment create | 2000 | 23.39 | 70.66 | 109.14 | 142.17 | 184.8 |
| Signed mock webhook | 2000 | 20.64 | 111.85 | 201.13 | 249.6 | 372.72 |
| Waiting-room leave | 2000 | 3.48 | 17.59 | 30.38 | 39.63 | 59.8 |

## Stage 3: Reconciled DB & Redis Invariants

| Invariant | Actual |
| --- | --- |
| WaitingRoomSession rows | `2000` |
| SeatHold rows | `2000` |
| PAID Order rows | `2000` |
| SUCCEEDED Payment rows | `2000` |
| WebhookEvent rows | `2000` |
| Tickets total / VALID | `2000` / `2000` |
| Distinct ticket seatIds / orderItemIds / ownerIds | `2000` / `2000` / `2000` |
| SOLD seats / holdId cleared / non-SOLD | `2000` / `2000` / `0` |
| PAYMENT_SUCCEEDED audit rows | `2000` |
| Redis active / queue remaining | `0` / `0` |
| Oversell count | `0` |

## Assertions

| Assertion | Expected | Actual | Result |
| --- | --- | --- | --- |
| Event provisioned with 2000 distinct seats | `2000` | `2000` | PASS |
| Stage 1: all 2000 waiting-room joins return HTTP 201 | `2000` | `2000` | PASS |
| Stage 1: exactly 100 initial ADMITTED sessions | `100` | `100` | PASS |
| Stage 1: exactly 1900 initial WAITING sessions | `1900` | `1900` | PASS |
| Stage 1: Redis active lease count === 100 | `100` | `100` | PASS |
| Stage 1: Redis queue count === 1900 | `1900` | `1900` | PASS |
| Stage 1: DB WaitingRoomSession count === 2000 | `2000` | `2000` | PASS |
| Stage 1: max reported active never exceeded capacity 100 | `true` | `true` | PASS |
| Stage 2: zero funnel errors across all 2000 users | `0` | `0` | PASS |
| Stage 2: completed exactly 2000 mock purchases | `2000` | `2000` | PASS |
| Stage 2: processed 20 waves of capacity 100 | `20` | `20` | PASS |
| Stage 2: observed peak concurrency stayed <= cap (10) | `true` | `true` | PASS |
| Reconciled DB SeatHold count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB PAID Order count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB SUCCEEDED Payment count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB WebhookEvent count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB Ticket count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB VALID Ticket count === 2000 | `2000` | `2000` | PASS |
| Reconciled DB distinct ticket seatIds === 2000 (no oversell) | `2000` | `2000` | PASS |
| Reconciled DB distinct ticket orderItemIds === 2000 | `2000` | `2000` | PASS |
| Reconciled DB distinct ticket ownerIds === 2000 (1 per independent user) | `2000` | `2000` | PASS |
| Reconciled DB SOLD seats === 2000 | `2000` | `2000` | PASS |
| Reconciled DB SOLD seats with cleared holdId === 2000 | `2000` | `2000` | PASS |
| Reconciled DB non-SOLD seats === 0 | `0` | `0` | PASS |
| Reconciled DB PAYMENT_SUCCEEDED audit rows === 2000 | `2000` | `2000` | PASS |
| Reconciled Redis active leases remaining === 0 | `0` | `0` | PASS |
| Reconciled Redis queue remaining === 0 | `0` | `0` | PASS |
| Oversell count === 0 | `0` | `0` | PASS |

## Cleanup

- **Redis Keys Deleted:** `true` (remaining: `0`)
- **Throttler Restored:** `true`
- **Fixture Closed:** `true`
- **Cleanup Completed (UTC):** `2026-12-13T03:26:59.315Z`

