# TickFlow Bounded Read-Only Load Test Report (smoke)

- **Target**: `https://d1umvs3letd44x.cloudfront.net`
- **Window (UTC)**: `2026-12-13T02:45:46.318Z` -> `2026-12-13T02:46:13.034Z` (26.72s)
- **Status**: `completed`
- **Totals**: 12 requests (12 ok, 0 errors, 0.0% err), p95=441.32ms, p99=445.16ms, peak_in_flight=2, unique_vus=6

## Plateau Summary

| Plateau | Target VUs | Unique VUs | Reqs | Errors | Err % | RPS | p95 (ms) | p99 (ms) | Peak In-Flight |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `smoke_6` | 6 | 6 | 8 | 0 | 0.0% | 0.5 | 383.71 | 433.63 | 2 |

## Health Probes

| Phase | Probes | OK | Failed | p95 (ms) |
|---|---:|---:|---:|---:|
| `pre` | 2 | 2 | 0 | 190.53 |
| `during` | 4 | 4 | 0 | 203.24 |
| `recovery` | 4 | 4 | 0 | 116.48 |
