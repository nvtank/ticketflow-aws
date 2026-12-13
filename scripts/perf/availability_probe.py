#!/usr/bin/env python3
"""
Lightweight independent availability probe for TickFlow live CloudFront site.

Runs every 15s for 10 minutes (600s), issuing 3 read-only GETs per cycle:
  1. GET /                                    (HTML content validation)
  2. GET /api/v1/events/demo-anh-trai-say-hi  (JSON content validation)
  3. GET /api/v1/health                       (HTTP + PG/Redis readiness)

Writes sanitized UTC-timestamped CSV to docs/evidence/load-2000/run/availability.csv.
"""

from __future__ import annotations

import asyncio
import csv
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import aiohttp

TARGET = "https://d1umvs3letd44x.cloudfront.net"
OUT_CSV = Path("docs/evidence/load-2000/run/availability.csv")
INTERVAL_S = 15.0
DURATION_S = 600.0
TIMEOUT_S = 12.0


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


async def probe_one(
    session: aiohttp.ClientSession,
    round_idx: int,
    elapsed_s: float,
    name: str,
    path: str,
) -> dict[str, object]:
    t0 = time.monotonic()
    status = 0
    ok = False
    content_ok = False
    pg = ""
    rd = ""
    err = ""
    headers = {
        "Accept": "text/html,application/xhtml+xml" if name == "web_home" else "application/json",
        "User-Agent": "TickFlow-Availability-Probe/1.0",
    }
    try:
        async with session.get(TARGET + path, headers=headers, allow_redirects=False) as resp:
            status = resp.status
            body = await resp.text()
            if status != 200:
                err = f"http_{status}"
            elif name == "web_home":
                ct = resp.headers.get("content-type", "").lower()
                low = body.lower()
                if "text/html" not in ct:
                    err = "unexpected_content_type"
                elif "<!doctype html>" not in low or "</html>" not in low or "TickFlow" not in body:
                    err = "content_invalid_html"
                else:
                    content_ok = True
                    ok = True
            elif name == "api_atsh":
                try:
                    data = json.loads(body)
                except json.JSONDecodeError:
                    err = "invalid_json"
                else:
                    if (
                        isinstance(data, dict)
                        and data.get("slug") == "demo-anh-trai-say-hi"
                        and data.get("status") == "PUBLISHED"
                        and isinstance(data.get("sections"), list)
                        and len(data["sections"]) >= 1
                    ):
                        content_ok = True
                        ok = True
                    else:
                        err = "content_invalid_atsh"
            elif name == "api_health":
                try:
                    data = json.loads(body)
                except json.JSONDecodeError:
                    err = "invalid_json"
                else:
                    deps = data.get("dependencies", {}) if isinstance(data, dict) else {}
                    pg = str(deps.get("postgres", ""))
                    rd = str(deps.get("redis", ""))
                    if isinstance(data, dict) and data.get("status") == "ok" and pg == "up" and rd == "up":
                        content_ok = True
                        ok = True
                    else:
                        err = f"unhealthy:pg={pg},redis={rd}"
    except asyncio.TimeoutError:
        err = "timeout"
    except aiohttp.ClientError as exc:
        err = f"client_{type(exc).__name__}"
    except Exception as exc:
        err = f"err_{type(exc).__name__}"

    latency_ms = round((time.monotonic() - t0) * 1000.0, 2)
    return {
        "ts_utc": utc_now_iso(),
        "round": round_idx,
        "elapsed_s": round(elapsed_s, 2),
        "probe": name,
        "path": path,
        "status_code": status,
        "latency_ms": latency_ms,
        "ok": ok,
        "content_ok": content_ok,
        "postgres": pg,
        "redis": rd,
        "error": err,
    }


async def main() -> int:
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "ts_utc",
        "round",
        "elapsed_s",
        "probe",
        "path",
        "status_code",
        "latency_ms",
        "ok",
        "content_ok",
        "postgres",
        "redis",
        "error",
    ]
    probes = [
        ("web_home", "/"),
        ("api_atsh", "/api/v1/events/demo-anh-trai-say-hi"),
        ("api_health", "/api/v1/health"),
    ]

    timeout = aiohttp.ClientTimeout(total=TIMEOUT_S, connect=5.0, sock_read=TIMEOUT_S)
    connector = aiohttp.TCPConnector(limit=6, limit_per_host=6, ttl_dns_cache=300)

    start_mono = time.monotonic()
    start_iso = utc_now_iso()
    print(f"Availability probe started at {start_iso} | target={TARGET} | interval={INTERVAL_S}s | duration={DURATION_S}s", flush=True)

    with OUT_CSV.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        f.flush()

        async with aiohttp.ClientSession(connector=connector, timeout=timeout) as session:
            round_idx = 0
            while True:
                now = time.monotonic()
                elapsed = now - start_mono
                if round_idx > 0 and elapsed > DURATION_S + 0.5:
                    break
                round_idx += 1
                rows = []
                for name, path in probes:
                    row = await probe_one(session, round_idx, time.monotonic() - start_mono, name, path)
                    rows.append(row)
                    writer.writerow(row)
                f.flush()

                summary_parts = [
                    f"{r['probe']}={r['status_code']}/{'OK' if r['ok'] else r['error']}({r['latency_ms']}ms)"
                    for r in rows
                ]
                print(f"[{rows[0]['ts_utc']}] r={round_idx:02d} " + " | ".join(summary_parts), flush=True)

                next_tick = start_mono + round_idx * INTERVAL_S
                if next_tick > start_mono + DURATION_S + 0.5:
                    break
                sleep_s = next_tick - time.monotonic()
                if sleep_s > 0:
                    await asyncio.sleep(sleep_s)

    print(f"Availability probe finished at {utc_now_iso()} | rounds={round_idx} | csv={OUT_CSV}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
