# TickFlow Bounded Read-Only Load Driver

Local async Python (`aiohttp`) read-only load driver locked to the verified Terraform CloudFront site (`https://d1umvs3letd44x.cloudfront.net`).

## Setup (scratch venv on `/dev/shm` due to tight root disk)

```bash
python3 -m venv /dev/shm/tick-preview/perf-venv
/dev/shm/tick-preview/perf-venv/bin/pip install --cache-dir /dev/shm/tick-preview/pip-cache aiohttp
```

## Tiny Smoke Test (default)

Exercises all 6 read-only GET endpoint types (`api_events_catalog`, `api_artists_list`, `api_artist_detail`, `api_atsh_detail`, `api_atsh_seats`, `web_html`), content validation, 5s timeseries, plateau metrics, and pre/during/recovery health checks with 6 VUs:

```bash
/dev/shm/tick-preview/perf-venv/bin/python scripts/perf/load_driver.py --mode smoke
```

Evidence is written to `docs/evidence/load-2000/run/smoke/`.

## Full 2000-VU Bounded Load Test (requires explicit `--go`)

- Stages: ramp 20s -> hold 60s at `100`, `500`, `1000`, `1500` VUs; ramp 25s -> hold 180s at `2000` VUs; followed by recovery health probes.
- Global anti-burst pacer: `<= 200 req/s`.
- Think time: `10–15s` randomized per VU, with randomized initial start jitter.
- Auto-abort: rolling 20s error rate `> 1%` (after `>= 100` samples), sustained rolling 20s `p95 > 3000ms` (2 consecutive 5s ticks), or `>= 2` consecutive health probe failures.

```bash
/dev/shm/tick-preview/perf-venv/bin/python scripts/perf/load_driver.py --mode full --go
```

Sanitized evidence is written to `docs/evidence/load-2000/run/`:
- `summary.json`
- `stage_boundaries.json`
- `timeseries_5s.csv`
- `health_checks.csv`
- `report.md`
