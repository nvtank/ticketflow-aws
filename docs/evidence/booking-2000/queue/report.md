# Waiting Room 2,000-User Isolated Queue Simulation Evidence

- **Generated (UTC):** 2026-12-13T03:20:06.846Z
- **Suite Started (UTC):** 2026-12-13T03:19:59.076Z
- **Suite Completed (UTC):** 2026-12-13T03:20:06.368Z
- **Result:** PASS

## Topology & Isolation Disclosure

- **Execution Topology:** 4 independent local Node.js `worker_threads` (`worker-1`..`worker-4`), each with its own V8 isolate, event loop, and HTTP keep-alive connection pool, driving real HTTP requests against the single local NestJS test server started by `bookingFixture(2000)` on `http://127.0.0.1:42363`.
- **Backing Datastores:** Isolated local test PostgreSQL (`127.0.0.1:55432/tixflow_test`) and isolated local test Redis (`127.0.0.1:56379`), with 2,000 independent customer users and 2,000 distinct persisted `UserSession` records + Bearer JWTs.
- **Throttler Override Disclosure:** Test-only in-process Nest `ThrottlerStorage.increment` override was applied **strictly inside this local `NODE_ENV=test` fixture** (guarded against non-local PostgreSQL, non-local Redis, and non-loopback HTTP) because all 4 local workers share loopback `127.0.0.1`. No `X-Forwarded-For` or IP spoofing tricks were used, no deployed/production HTTP rate limits were altered, and zero AWS/production calls were made.
- **Privacy & Secrets:** Zero JWTs, emails, credentials, or PII are logged or saved in this evidence directory.

## Overall Join Metrics (2,000 Independent Users, Capacity 100)

| Metric | Value |
| --- | --- |
| Total Independent Users | 2000 |
| Distinct ADMITTED | 100 |
| Distinct WAITING | 1900 |
| Observed Peak Global Concurrency | 24 |
| Overall Join Throughput (req/s) | 289.46 |
| Join Latency p50 / p95 / p99 / max (ms) | 59.94 / 94.28 / 110.37 / 138.05 |

## Stage Breakdown

| Stage | Op | Completed | Ok/Fail | Peak/Max Concurrency | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stage-1-ramp-admission | join | 200 | 200/0 | 8/8 | 189.16 | 27.62 | 46.03 | 103.97 | 108.49 |
| stage-2-ramp-queue | join | 600 | 600/0 | 16/16 | 302.69 | 44.33 | 58.84 | 67.31 | 101.83 |
| stage-3-peak-sustained | join | 1200 | 1200/0 | 24/24 | 311.46 | 69.48 | 102.27 | 114.51 | 138.05 |
| stage-4-promotion-leave | leave | 20 | 20/0 | 8/8 | 157.25 | 14.78 | 24.53 | 24.54 | 24.54 |
| stage-5-promotion-verify | status | 41 | 41/0 | 12/12 | 231.16 | 21.98 | 51.7 | 52.61 | 52.61 |

## Queue Promotion Verification

- **Leaves Dispatched:** 20 admitted users
- **FIFO Promoted Confirmed (`ADMITTED` + token):** 20/20
- **Leavers Confirmed (`NOT_JOINED`):** 20/20
- **21st Waiting User New Position:** 1
- **Post-Promotion Redis Active / Queue:** 100 / 1880

## Assertions

| Status | Assertion | Expected | Actual |
| --- | --- | --- | --- |
| PASS | all_2000_join_requests_succeeded_http_201 | 2000 HTTP 201, 0 failed | 2000 HTTP 201, 0 failed |
| PASS | distinct_admitted_equals_capacity_100 | 100 distinct ADMITTED with token | 100 distinct ADMITTED (100 with token) |
| PASS | distinct_waiting_equals_1900 | 1900 distinct WAITING, 0 overlap | 1900 distinct WAITING (1900 without token), 0 overlap |
| PASS | admission_limit_never_exceeded | active <= 100, Redis active=100, queue=1900 | maxReportedActive=100, Redis active=100, queue=1900 |
| PASS | postgres_sessions_match_2000_total_and_100_admitted | total=2000, admitted=100 | total=2000, admitted=100 |
| PASS | bounded_concurrency_enforced_across_4_workers | 1..24 | 24 |
| PASS | fifo_queue_promotion_verified | leaves=20, promoted=20, notJoined=20, nextPos=1, active=100, queue=1880 | leaves=20, promoted=20, notJoined=20, nextPos=1, active=100/100, queue=1880 |
| PASS | redis_event_keys_cleaned_up | 0 remaining Redis keys | 0 remaining Redis keys |

## Cleanup

- **Event Redis Keys Deleted:** true (remaining keys: 0)
- **Fixture DB & App Closed:** true
- **Cleanup Completed (UTC):** 2026-12-13T03:20:06.846Z
