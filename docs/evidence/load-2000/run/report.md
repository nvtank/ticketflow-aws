# TickFlow Bounded Read-Only Load Test Report (full)

- **Target**: `https://d1umvs3letd44x.cloudfront.net`
- **Window (UTC)**: `2026-12-13T02:47:09.264Z` -> `2026-12-13T02:49:28.208Z` (138.94s)
- **Status**: `aborted` (`rolling_20s_error_rate 3.86% > 1.00% (29/752 samples)` at `2026-12-13T02:49:01.976Z`)
- **Totals**: 1570 requests (1541 ok, 29 errors, 1.847% err), p95=197.61ms, p99=309.04ms, peak_in_flight=14, unique_vus=500

## Plateau Summary

| Plateau | Target VUs | Unique VUs | Reqs | Errors | Err % | RPS | p95 (ms) | p99 (ms) | Peak In-Flight |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `plateau_100` | 100 | 100 | 488 | 0 | 0.0% | 8.13 | 177.29 | 247.97 | 6 |
| `plateau_500` | 500 | 460 | 477 | 29 | 6.08% | 39.08 | 247.33 | 367.11 | 14 |

## Health Probes

| Phase | Probes | OK | Failed | p95 (ms) |
|---|---:|---:|---:|---:|
| `pre` | 2 | 2 | 0 | 222.93 |
| `during` | 21 | 21 | 0 | 165.68 |
| `recovery` | 12 | 12 | 0 | 128.79 |
