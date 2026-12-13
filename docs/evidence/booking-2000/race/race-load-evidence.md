# Booking Race-Load & Webhook Idempotency Evidence

- **Generated (UTC):** `2026-12-13T03:19:56.224Z`
- **Suite Window (UTC):** `2026-12-13T03:19:52.869Z` -> `2026-12-13T03:19:56.224Z`
- **Local Test DB:** `postgresql://127.0.0.1:55432/tixflow_test`
- **Local Test Redis:** `redis://127.0.0.1:56379`
- **Payment Provider:** `provider-override-mock` (external calls: `0`)
- **Provider Invocations:** createPayment=`11`, verifyWebhook=`23`, getPaymentStatus=`0`
- **Overall Result:** **PASS** (41/41 assertions passed)

## Scenario 1: 100 Simultaneous Holds on One Seat + Winner Checkout + Webhook Double-Delivery

- **Window (UTC):** `2026-12-13T03:19:53.727Z` -> `2026-12-13T03:19:55.336Z`
- **Contenders:** 100 independent customer accounts
- **Hold Status Distribution:** `{"201":1,"409":99}`
- **Hold Latency (ms):** wall=1251.82, min=213.61, p50=852.81, p95=1215.41, p99=1241.94, max=1248.48
- **Winner Account Index:** `0`
- **Checkout:** orderStatus=`201` (53.47 ms, 1200000 VND), paymentStatus=`201` (40.45 ms, provider=`mock`)
- **Webhook Idempotency:** concurrent=2, replay=1, statuses=`{"200":3}`, concurrentWall=107.01 ms, replay=22.51 ms

### DB Invariants (Scenario 1)

| Invariant | Actual |
| --- | --- |
| Seat holds for event | `1` |
| Order status | `PAID` |
| Payment status | `SUCCEEDED` |
| Seat status (after webhook / after reconcile) | `SOLD` / `SOLD` |
| Seat holdId cleared | `true` |
| Tickets for event / for seat / VALID | `1` / `1` / `1` |
| WebhookEvent rows | `1` |
| PAYMENT_SUCCEEDED audit rows | `1` |

### Assertions (Scenario 1)

| Assertion | Expected | Actual | Result |
| --- | --- | --- | --- |
| 100-way hold: exactly 1 winner (HTTP 201) | `1` | `1` | PASS |
| 100-way hold: exactly 99 conflicts (HTTP 409) | `99` | `99` | PASS |
| 100-way hold: zero unexpected status codes | `0` | `0` | PASS |
| DB seatHold count after race === 1 | `1` | `1` | PASS |
| DB seat status after race === HELD | `HELD` | `HELD` | PASS |
| DB seat holdId matches winner hold | `true` | `true` | PASS |
| Winner order creation returns HTTP 201 | `201` | `201` | PASS |
| Winner order totalVnd === 1200000 | `1200000` | `1200000` | PASS |
| Mock payment creation returns HTTP 201 | `201` | `201` | PASS |
| Payment provider is mock | `mock` | `mock` | PASS |
| Payment initial status is PENDING | `PENDING` | `PENDING` | PASS |
| All 3 duplicate webhook deliveries return HTTP 200 | `true` | `true` | PASS |
| Order transitions to PAID | `PAID` | `PAID` | PASS |
| Payment transitions to SUCCEEDED | `SUCCEEDED` | `SUCCEEDED` | PASS |
| Seat transitions to SOLD | `SOLD` | `SOLD` | PASS |
| Seat holdId is cleared after sale | `true` | `true` | PASS |
| Seat remains SOLD after lifecycle reconcile | `SOLD` | `SOLD` | PASS |
| DB has exactly 1 ticket for event (no duplicates) | `1` | `1` | PASS |
| DB has exactly 1 ticket for seat (no duplicates) | `1` | `1` | PASS |
| Issued ticket is VALID | `1` | `1` | PASS |
| Issued ticket belongs to race winner | `true` | `true` | PASS |
| DB recorded exactly 1 WebhookEvent despite 3 deliveries | `1` | `1` | PASS |
| DB recorded exactly 1 PAYMENT_SUCCEEDED audit log | `1` | `1` | PASS |
| Winner can fetch own ticket (HTTP 200) | `200` | `200` | PASS |
| Non-owner cannot fetch winner ticket (HTTP 403) | `403` | `403` | PASS |
| Hold attempt on SOLD seat returns HTTP 409 | `409` | `409` | PASS |

## Scenario 2: Multi-Seat Concurrent Successful Users + Webhook Double-Delivery

- **Window (UTC):** `2026-12-13T03:19:55.338Z` -> `2026-12-13T03:19:56.223Z`
- **Workload:** 10 independent customer accounts x 2 seats = 20 seats
- **Hold Phase:** statuses=`{"201":10}`, wall=149.11 ms, p95=148.41 ms
- **Order Phase:** statuses=`{"201":10}`, wall=160.17 ms, p95=159.71 ms
- **Payment Create Phase:** statuses=`{"201":10}`, wall=167.03 ms, p95=166.34 ms
- **Webhook Double-Delivery Phase:** deliveries=20 (2/payment), statuses=`{"200":20}`, wall=368.97 ms, p95=354.29 ms

### DB Invariants (Scenario 2)

| Invariant | Actual |
| --- | --- |
| Seat holds for event | `10` |
| PAID orders | `10` |
| SUCCEEDED payments | `10` |
| WebhookEvent rows (deduped) | `10` |
| Tickets total / distinct seats / distinct orderItems | `20` / `20` / `20` |
| SOLD seats / holdId cleared | `20` / `20` |
| PAYMENT_SUCCEEDED audit rows | `10` |

### Assertions (Scenario 2)

| Assertion | Expected | Actual | Result |
| --- | --- | --- | --- |
| All 10 multi-seat holds succeed (HTTP 201) | `10` | `10` | PASS |
| All 10 multi-seat orders succeed (HTTP 201) | `10` | `10` | PASS |
| All 10 multi-seat orders priced at 2400000 VND | `true` | `true` | PASS |
| All 10 mock payment creations succeed (HTTP 201) | `10` | `10` | PASS |
| All 20 duplicate multi-seat webhook deliveries return HTTP 200 | `20` | `20` | PASS |
| Multi-seat DB seatHold count === 10 | `10` | `10` | PASS |
| Multi-seat DB PAID orders === 10 | `10` | `10` | PASS |
| Multi-seat DB SUCCEEDED payments === 10 | `10` | `10` | PASS |
| Multi-seat DB WebhookEvent rows === 10 (deduped from 20) | `10` | `10` | PASS |
| Multi-seat DB ticket count === 20 | `20` | `20` | PASS |
| Multi-seat DB distinct ticket seatIds === 20 (zero duplicates) | `20` | `20` | PASS |
| Multi-seat DB distinct ticket orderItemIds === 20 (zero duplicates) | `20` | `20` | PASS |
| Multi-seat DB SOLD seats === 20 | `20` | `20` | PASS |
| Multi-seat DB SOLD seats with cleared holdId === 20 | `20` | `20` | PASS |
| Multi-seat DB PAYMENT_SUCCEEDED audit rows === 10 | `10` | `10` | PASS |

