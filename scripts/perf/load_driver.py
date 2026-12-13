#!/usr/bin/env python3
"""
Bounded, read-only async HTTP load driver for TickFlow live CloudFront site.

Strict scope & safety:
- Target locked to verified Terraform CloudFront origin: https://d1umvs3letd44x.cloudfront.net
- Read-only HTTP GET only (no writes, auth, payments, third parties, or bypasses)
- Normal DNS resolution via standard aiohttp TCPConnector
- Independent logical VU loops with randomized start offsets and 10-15s think time
- Global anti-burst rate pacer capped at <= 200 req/s
- Automatic abort on:
    * rolling 20s error rate > 1.0% (after >= 100 samples)
    * sustained rolling 20s p95 > 3000ms (2 consecutive 5s checks with >= 20 samples)
    * consecutive health check failures (>= 2)
- Full 2000-VU load requires explicit --mode full --go; default is --mode smoke.
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import math
import os
import random
import signal
import sys
import time
from collections import Counter, defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlparse

import aiohttp

ALLOWED_ORIGIN = "https://d1umvs3letd44x.cloudfront.net"
ATSH_SLUG = "demo-anh-trai-say-hi"
ARTIST_SLUGS = ("blackpink", "anh-tu-atus", "aespa", "amee")

DEFAULT_FULL_STAGES = [
    # (name, target_vus, ramp_s, hold_s)
    ("plateau_100", 100, 20, 60),
    ("plateau_500", 500, 20, 60),
    ("plateau_1000", 1000, 20, 60),
    ("plateau_1500", 1500, 20, 60),
    ("plateau_2000", 2000, 25, 180),
]

DEFAULT_SMOKE_STAGES = [
    ("smoke_6", 6, 6, 16),
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    if len(s) == 1:
        return round(s[0], 2)
    k = (len(s) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(s[int(k)], 2)
    return round(s[f] + (s[c] - s[f]) * (k - f), 2)


class SmoothRatePacer:
    """Strictly paces requests to <= max_rps with zero bursts."""

    def __init__(self, max_rps: float) -> None:
        if max_rps <= 0:
            raise ValueError("max_rps must be > 0")
        self.interval = 1.0 / max_rps
        self._lock = asyncio.Lock()
        self._next_slot = 0.0

    async def acquire(self, stop_event: asyncio.Event) -> bool:
        async with self._lock:
            now = time.monotonic()
            if self._next_slot <= now:
                self._next_slot = now + self.interval
                wait = 0.0
            else:
                wait = self._next_slot - now
                self._next_slot += self.interval
        if wait > 0:
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=wait)
                return False
            except asyncio.TimeoutError:
                pass
        return not stop_event.is_set()


@dataclass(frozen=True)
class EndpointSpec:
    name: str
    path_fn: Callable[[random.Random], str]
    weight: float
    kind: str  # "json" or "html"
    validator: Callable[[str, Any], tuple[bool, str]]


def validate_catalog(body: str, parsed: Any) -> tuple[bool, str]:
    if not isinstance(parsed, dict):
        return False, "not_object"
    items = parsed.get("items")
    if not isinstance(items, list) or len(items) < 1:
        return False, "empty_items"
    if "pagination" not in parsed:
        return False, "missing_pagination"
    return True, "ok"


def validate_artists_list(body: str, parsed: Any) -> tuple[bool, str]:
    if not isinstance(parsed, dict):
        return False, "not_object"
    items = parsed.get("items")
    if not isinstance(items, list) or len(items) < 1:
        return False, "empty_items"
    return True, "ok"


def validate_artist_detail(body: str, parsed: Any) -> tuple[bool, str]:
    if not isinstance(parsed, dict):
        return False, "not_object"
    if not parsed.get("slug") or not parsed.get("name"):
        return False, "missing_artist_fields"
    return True, "ok"


def validate_atsh_detail(body: str, parsed: Any) -> tuple[bool, str]:
    if not isinstance(parsed, dict):
        return False, "not_object"
    if parsed.get("slug") != ATSH_SLUG:
        return False, "slug_mismatch"
    if parsed.get("status") != "PUBLISHED":
        return False, "not_published"
    sections = parsed.get("sections")
    if not isinstance(sections, list) or len(sections) < 1:
        return False, "missing_sections"
    return True, "ok"


def validate_atsh_seats(body: str, parsed: Any) -> tuple[bool, str]:
    if not isinstance(parsed, dict):
        return False, "not_object"
    seats = parsed.get("seats")
    if not parsed.get("eventId") or not isinstance(seats, list) or len(seats) < 1:
        return False, "missing_seats"
    return True, "ok"


def validate_web_html(body: str, parsed: Any) -> tuple[bool, str]:
    lower = body.lower()
    if "<!doctype html>" not in lower:
        return False, "missing_doctype"
    if "</html>" not in lower:
        return False, "truncated_html"
    if "TickFlow" not in body:
        return False, "missing_brand_marker"
    return True, "ok"


ENDPOINTS: list[EndpointSpec] = [
    EndpointSpec(
        name="api_events_catalog",
        path_fn=lambda rng: "/api/v1/events",
        weight=0.25,
        kind="json",
        validator=validate_catalog,
    ),
    EndpointSpec(
        name="api_artists_list",
        path_fn=lambda rng: "/api/v1/artists",
        weight=0.12,
        kind="json",
        validator=validate_artists_list,
    ),
    EndpointSpec(
        name="api_artist_detail",
        path_fn=lambda rng: f"/api/v1/artists/{rng.choice(ARTIST_SLUGS)}",
        weight=0.13,
        kind="json",
        validator=validate_artist_detail,
    ),
    EndpointSpec(
        name="api_atsh_detail",
        path_fn=lambda rng: f"/api/v1/events/{ATSH_SLUG}",
        weight=0.22,
        kind="json",
        validator=validate_atsh_detail,
    ),
    EndpointSpec(
        name="api_atsh_seats",
        path_fn=lambda rng: f"/api/v1/events/{ATSH_SLUG}/seats",
        weight=0.18,
        kind="json",
        validator=validate_atsh_seats,
    ),
    EndpointSpec(
        name="web_html",
        path_fn=lambda rng: rng.choice(["/", f"/events/{ATSH_SLUG}", "/artists"]),
        weight=0.10,
        kind="html",
        validator=validate_web_html,
    ),
]


@dataclass
class Sample:
    ts: float
    vu_id: int
    endpoint: str
    stage: str
    status: int
    latency_ms: float
    ok: bool
    error_code: str


@dataclass
class PlateauStats:
    name: str
    target_vus: int
    start_ts: float = 0.0
    end_ts: float = 0.0
    start_iso: str = ""
    end_iso: str = ""
    requests: int = 0
    ok: int = 0
    errors: int = 0
    latencies_ms: list[float] = field(default_factory=list)
    unique_vus: set[int] = field(default_factory=set)
    peak_in_flight: int = 0
    status_counts: Counter = field(default_factory=Counter)
    error_counts: Counter = field(default_factory=Counter)


class LoadDriver:
    def __init__(self, args: argparse.Namespace) -> None:
        parsed = urlparse(args.base_url.rstrip("/"))
        normalized = f"{parsed.scheme}://{parsed.netloc}"
        if normalized != ALLOWED_ORIGIN:
            raise SystemExit(
                f"REFUSED: target {normalized!r} does not match allowed origin {ALLOWED_ORIGIN!r}"
            )
        self.base_url = normalized
        self.mode = args.mode
        self.max_rps = args.max_rps
        self.think_min = args.think_min
        self.think_max = args.think_max
        self.max_connections = args.max_connections
        self.req_timeout_s = args.request_timeout
        self.err_abort_pct = args.err_abort_pct
        self.err_abort_min_samples = args.err_abort_min_samples
        self.p95_abort_ms = args.p95_abort_ms
        self.p95_abort_ticks = args.p95_abort_ticks
        self.max_health_failures = args.max_health_failures
        self.recovery_probes = args.recovery_probes
        self.recovery_interval_s = args.recovery_interval
        self.out_dir = Path(args.out_dir)
        self.seed = args.seed

        self.stages = DEFAULT_FULL_STAGES if self.mode == "full" else DEFAULT_SMOKE_STAGES
        self.pacer = SmoothRatePacer(self.max_rps)
        self.stop_event = asyncio.Event()
        self.abort_reason: str | None = None
        self.abort_iso: str | None = None

        self.run_start_mono = 0.0
        self.run_start_iso = ""
        self.run_end_iso = ""

        self.current_stage = "init"
        self.current_target_vus = 0
        self.current_plateau_name: str | None = None

        self.in_flight = 0
        self.peak_in_flight = 0
        self.bucket_peak_in_flight = 0

        self.stage_boundaries: list[dict[str, Any]] = []
        self.plateau_stats: dict[str, PlateauStats] = {}
        self.rolling_20s: deque[Sample] = deque()
        self.bucket_samples: list[Sample] = []
        self.timeseries_rows: list[dict[str, Any]] = []
        self.health_rows: list[dict[str, Any]] = []

        self.total_requests = 0
        self.total_ok = 0
        self.total_errors = 0
        self.all_latencies_ms: list[float] = []
        self.all_unique_vus: set[int] = set()
        self.status_counts: Counter = Counter()
        self.error_counts: Counter = Counter()
        self.endpoint_stats: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"requests": 0, "ok": 0, "errors": 0, "latencies_ms": []}
        )

        self._high_p95_streak = 0
        self._health_fail_streak = 0
        self._vu_tasks: list[asyncio.Task[Any]] = []
        self._next_vu_id = 1
        self._endpoint_weights = [e.weight for e in ENDPOINTS]

    def trigger_abort(self, reason: str) -> None:
        if self.abort_reason is None:
            self.abort_reason = reason
            self.abort_iso = utc_now_iso()
            print(f"[ABORT {self.abort_iso}] {reason}", flush=True)
            self.stop_event.set()

    def _record_sample(self, sample: Sample) -> None:
        self.total_requests += 1
        if sample.ok:
            self.total_ok += 1
        else:
            self.total_errors += 1
            self.error_counts[sample.error_code] += 1
        self.status_counts[str(sample.status)] += 1
        self.all_latencies_ms.append(sample.latency_ms)
        self.all_unique_vus.add(sample.vu_id)

        ep = self.endpoint_stats[sample.endpoint]
        ep["requests"] += 1
        if sample.ok:
            ep["ok"] += 1
        else:
            ep["errors"] += 1
        ep["latencies_ms"].append(sample.latency_ms)

        self.rolling_20s.append(sample)
        self.bucket_samples.append(sample)

        if self.current_plateau_name and self.current_plateau_name in self.plateau_stats:
            ps = self.plateau_stats[self.current_plateau_name]
            ps.requests += 1
            if sample.ok:
                ps.ok += 1
            else:
                ps.errors += 1
                ps.error_counts[sample.error_code] += 1
            ps.status_counts[str(sample.status)] += 1
            ps.latencies_ms.append(sample.latency_ms)
            ps.unique_vus.add(sample.vu_id)

    def _prune_rolling_20s(self, now: float) -> None:
        cutoff = now - 20.0
        while self.rolling_20s and self.rolling_20s[0].ts < cutoff:
            self.rolling_20s.popleft()

    async def _sleep_or_stop(self, seconds: float) -> bool:
        if seconds <= 0:
            return not self.stop_event.is_set()
        try:
            await asyncio.wait_for(self.stop_event.wait(), timeout=seconds)
            return False
        except asyncio.TimeoutError:
            return not self.stop_event.is_set()

    async def _execute_get(
        self,
        session: aiohttp.ClientSession,
        vu_id: int,
        spec: EndpointSpec,
        rng: random.Random,
    ) -> None:
        path = spec.path_fn(rng)
        url = self.base_url + path
        stage_snap = self.current_stage

        self.in_flight += 1
        if self.in_flight > self.peak_in_flight:
            self.peak_in_flight = self.in_flight
        if self.in_flight > self.bucket_peak_in_flight:
            self.bucket_peak_in_flight = self.in_flight
        if self.current_plateau_name and self.current_plateau_name in self.plateau_stats:
            ps = self.plateau_stats[self.current_plateau_name]
            if self.in_flight > ps.peak_in_flight:
                ps.peak_in_flight = self.in_flight

        t0 = time.monotonic()
        status = 0
        ok = False
        err_code = ""
        try:
            headers = {
                "Accept": "application/json" if spec.kind == "json" else "text/html,application/xhtml+xml",
                "User-Agent": "TickFlow-Perf-ReadOnly/1.0",
            }
            async with session.get(url, headers=headers, allow_redirects=False) as resp:
                status = resp.status
                body = await resp.text()
                if status != 200:
                    err_code = f"http_{status}"
                else:
                    if spec.kind == "json":
                        try:
                            parsed = json.loads(body)
                        except json.JSONDecodeError:
                            parsed = None
                            err_code = "invalid_json"
                        if not err_code:
                            valid, reason = spec.validator(body, parsed)
                            if valid:
                                ok = True
                            else:
                                err_code = f"content_{reason}"
                    else:
                        ct = resp.headers.get("content-type", "").lower()
                        if "text/html" not in ct:
                            err_code = "unexpected_content_type"
                        else:
                            valid, reason = spec.validator(body, None)
                            if valid:
                                ok = True
                            else:
                                err_code = f"content_{reason}"
        except asyncio.TimeoutError:
            err_code = "timeout"
        except aiohttp.ClientError as exc:
            err_code = f"client_{type(exc).__name__}"
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            err_code = f"err_{type(exc).__name__}"
        finally:
            self.in_flight -= 1

        latency_ms = (time.monotonic() - t0) * 1000.0
        self._record_sample(
            Sample(
                ts=time.monotonic(),
                vu_id=vu_id,
                endpoint=spec.name,
                stage=stage_snap,
                status=status,
                latency_ms=latency_ms,
                ok=ok,
                error_code=err_code,
            )
        )

    async def _vu_loop(
        self,
        vu_id: int,
        session: aiohttp.ClientSession,
        initial_delay_s: float,
    ) -> None:
        rng = random.Random(self.seed + vu_id * 10007)
        # Randomized initial start offset to prevent synchronized waves
        if not await self._sleep_or_stop(initial_delay_s):
            return

        # In smoke mode, guarantee every endpoint type is exercised at least once
        smoke_forced_idx = (vu_id - 1) % len(ENDPOINTS) if self.mode == "smoke" else None
        first_iter = True

        while not self.stop_event.is_set():
            if not await self.pacer.acquire(self.stop_event):
                break
            if first_iter and smoke_forced_idx is not None:
                spec = ENDPOINTS[smoke_forced_idx]
            else:
                spec = rng.choices(ENDPOINTS, weights=self._endpoint_weights, k=1)[0]
            first_iter = False

            await self._execute_get(session, vu_id, spec, rng)

            think_s = rng.uniform(self.think_min, self.think_max)
            if not await self._sleep_or_stop(think_s):
                break

    async def _probe_health(
        self,
        session: aiohttp.ClientSession,
        phase: str,
        endpoint: str = "/api/v1/health",
    ) -> bool:
        t0 = time.monotonic()
        status = 0
        ok = False
        pg = ""
        rd = ""
        err = ""
        try:
            async with session.get(
                self.base_url + endpoint,
                headers={"Accept": "application/json", "User-Agent": "TickFlow-Perf-Health/1.0"},
                allow_redirects=False,
            ) as resp:
                status = resp.status
                body = await resp.text()
                if status == 200:
                    data = json.loads(body)
                    if endpoint == "/api/v1/health":
                        deps = data.get("dependencies", {}) if isinstance(data, dict) else {}
                        pg = str(deps.get("postgres", ""))
                        rd = str(deps.get("redis", ""))
                        ok = data.get("status") == "ok" and pg == "up" and rd == "up"
                        if not ok:
                            err = f"unhealthy_deps:pg={pg},redis={rd}"
                    else:
                        ok = isinstance(data, dict) and data.get("status") == "ok"
                        if not ok:
                            err = "unhealthy_live"
                else:
                    err = f"http_{status}"
        except asyncio.TimeoutError:
            err = "timeout"
        except Exception as exc:
            err = f"err_{type(exc).__name__}"

        latency_ms = round((time.monotonic() - t0) * 1000.0, 2)
        self.health_rows.append(
            {
                "ts_utc": utc_now_iso(),
                "phase": phase,
                "stage": self.current_stage,
                "endpoint": endpoint,
                "status_code": status,
                "latency_ms": latency_ms,
                "ok": ok,
                "postgres": pg,
                "redis": rd,
                "error": err,
            }
        )
        return ok

    async def _monitor_loop(self, session: aiohttp.ClientSession) -> None:
        """Every 5s: emit timeseries bucket, evaluate abort guardrails, and probe health."""
        bucket_start = time.monotonic()
        while not self.stop_event.is_set():
            if not await self._sleep_or_stop(5.0):
                break
            now = time.monotonic()
            dt = max(0.001, now - bucket_start)
            bucket_start = now

            samples = self.bucket_samples
            self.bucket_samples = []
            bucket_peak = self.bucket_peak_in_flight
            self.bucket_peak_in_flight = self.in_flight

            self._prune_rolling_20s(now)
            r_samples = list(self.rolling_20s)
            r_count = len(r_samples)
            r_errs = sum(1 for s in r_samples if not s.ok)
            r_err_pct = round((r_errs / r_count) * 100.0, 3) if r_count else 0.0
            r_p95 = percentile([s.latency_ms for s in r_samples], 95)

            b_count = len(samples)
            b_ok = sum(1 for s in samples if s.ok)
            b_err = b_count - b_ok
            b_lats = [s.latency_ms for s in samples]
            b_vus = len({s.vu_id for s in samples})

            row = {
                "ts_utc": utc_now_iso(),
                "elapsed_s": round(now - self.run_start_mono, 2),
                "stage": self.current_stage,
                "target_vus": self.current_target_vus,
                "active_vus_in_bucket": b_vus,
                "requests": b_count,
                "ok": b_ok,
                "errors": b_err,
                "error_rate_pct": round((b_err / b_count) * 100.0, 3) if b_count else 0.0,
                "rps": round(b_count / dt, 2),
                "p50_ms": percentile(b_lats, 50),
                "p95_ms": percentile(b_lats, 95),
                "p99_ms": percentile(b_lats, 99),
                "peak_in_flight": bucket_peak,
                "rolling_20s_samples": r_count,
                "rolling_20s_err_pct": r_err_pct,
                "rolling_20s_p95_ms": r_p95,
            }
            self.timeseries_rows.append(row)
            print(
                f"[{row['elapsed_s']:6.1f}s] stage={row['stage']:<18} vus={row['target_vus']:4d} "
                f"rps={row['rps']:6.2f} ok={b_ok:4d} err={b_err:3d} "
                f"p95={row['p95_ms']:7.1f}ms r20_err={r_err_pct:5.2f}%({r_count}) "
                f"r20_p95={r_p95:7.1f}ms inflight_pk={bucket_peak:3d}",
                flush=True,
            )

            # Guardrail 1: Rolling 20s error rate > 1% after >= 100 samples
            if r_count >= self.err_abort_min_samples and r_err_pct > self.err_abort_pct:
                self.trigger_abort(
                    f"rolling_20s_error_rate {r_err_pct:.2f}% > {self.err_abort_pct:.2f}% "
                    f"({r_errs}/{r_count} samples)"
                )
                break

            # Guardrail 2: Sustained rolling 20s p95 > 3000ms
            if r_count >= 20 and r_p95 > self.p95_abort_ms:
                self._high_p95_streak += 1
                if self._high_p95_streak >= self.p95_abort_ticks:
                    self.trigger_abort(
                        f"sustained_rolling_20s_p95 {r_p95:.1f}ms > {self.p95_abort_ms:.1f}ms "
                        f"for {self._high_p95_streak} consecutive 5s ticks"
                    )
                    break
            else:
                self._high_p95_streak = 0

            # Guardrail 3: Live health check during load
            healthy = await self._probe_health(session, phase="during", endpoint="/api/v1/health")
            if healthy:
                self._health_fail_streak = 0
            else:
                self._health_fail_streak += 1
                if self._health_fail_streak >= self.max_health_failures:
                    self.trigger_abort(
                        f"health_check_failed {self._health_fail_streak} consecutive times"
                    )
                    break

    def _mark_stage_start(self, stage_name: str, phase_type: str, target_vus: int) -> dict[str, Any]:
        self.current_stage = stage_name
        self.current_target_vus = target_vus
        entry = {
            "stage": stage_name,
            "type": phase_type,
            "target_vus": target_vus,
            "start_utc": utc_now_iso(),
            "start_elapsed_s": round(time.monotonic() - self.run_start_mono, 2),
            "end_utc": "",
            "end_elapsed_s": 0.0,
        }
        self.stage_boundaries.append(entry)
        return entry

    def _mark_stage_end(self, entry: dict[str, Any]) -> None:
        entry["end_utc"] = utc_now_iso()
        entry["end_elapsed_s"] = round(time.monotonic() - self.run_start_mono, 2)

    async def run(self) -> int:
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.run_start_mono = time.monotonic()
        self.run_start_iso = utc_now_iso()

        connector = aiohttp.TCPConnector(
            limit=self.max_connections,
            limit_per_host=self.max_connections,
            ttl_dns_cache=300,
            enable_cleanup_closed=True,
        )
        timeout = aiohttp.ClientTimeout(
            total=self.req_timeout_s,
            connect=min(5.0, self.req_timeout_s),
            sock_read=self.req_timeout_s,
        )

        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            try:
                loop.add_signal_handler(sig, lambda s=sig: self.trigger_abort(f"signal_{s.name}"))
            except NotImplementedError:
                pass

        print(
            f"Starting TickFlow read-only load driver | mode={self.mode} | target={self.base_url} | "
            f"max_rps={self.max_rps} | think={self.think_min}-{self.think_max}s",
            flush=True,
        )

        async with aiohttp.ClientSession(connector=connector, timeout=timeout) as session:
            # Pre-load health verification
            pre_entry = self._mark_stage_start("pre_health", "health", 0)
            live_ok = await self._probe_health(session, phase="pre", endpoint="/api/v1/health/live")
            ready_ok = await self._probe_health(session, phase="pre", endpoint="/api/v1/health")
            self._mark_stage_end(pre_entry)
            if not (live_ok and ready_ok):
                self.trigger_abort("pre_load_health_check_failed")
            else:
                monitor_task = asyncio.create_task(self._monitor_loop(session))
                try:
                    current_vus = 0
                    for plateau_name, target_vus, ramp_s, hold_s in self.stages:
                        if self.stop_event.is_set():
                            break

                        # Ramp phase
                        delta = target_vus - current_vus
                        ramp_entry = self._mark_stage_start(f"ramp_{target_vus}", "ramp", target_vus)
                        self.current_plateau_name = None
                        if delta > 0:
                            step_delay = ramp_s / delta
                            rng = random.Random(self.seed + target_vus)
                            for i in range(delta):
                                if self.stop_event.is_set():
                                    break
                                vu_id = self._next_vu_id
                                self._next_vu_id += 1
                                # Randomized initial start within a bounded jitter window
                                init_jitter = rng.uniform(0.0, min(self.think_min, 3.0 if self.mode == "smoke" else 10.0))
                                task = asyncio.create_task(self._vu_loop(vu_id, session, init_jitter))
                                self._vu_tasks.append(task)
                                current_vus += 1
                                if i < delta - 1:
                                    if not await self._sleep_or_stop(step_delay):
                                        break
                        self._mark_stage_end(ramp_entry)

                        if self.stop_event.is_set():
                            break

                        # Hold (plateau) phase
                        ps = PlateauStats(
                            name=plateau_name,
                            target_vus=target_vus,
                            start_ts=time.monotonic(),
                            start_iso=utc_now_iso(),
                        )
                        self.plateau_stats[plateau_name] = ps
                        self.current_plateau_name = plateau_name
                        hold_entry = self._mark_stage_start(f"hold_{target_vus}", "hold", target_vus)
                        await self._sleep_or_stop(hold_s)
                        ps.end_ts = time.monotonic()
                        ps.end_iso = utc_now_iso()
                        self.current_plateau_name = None
                        self._mark_stage_end(hold_entry)
                finally:
                    # Stop all VUs cleanly
                    self.stop_event.set()
                    for t in self._vu_tasks:
                        t.cancel()
                    if self._vu_tasks:
                        await asyncio.gather(*self._vu_tasks, return_exceptions=True)
                    monitor_task.cancel()
                    await asyncio.gather(monitor_task, return_exceptions=True)

            # Post-load recovery health probes (fresh session check without stop_event blocking)
            rec_entry = self._mark_stage_start("recovery_health", "recovery", 0)
            for idx in range(self.recovery_probes):
                await self._probe_health(session, phase="recovery", endpoint="/api/v1/health/live")
                await self._probe_health(session, phase="recovery", endpoint="/api/v1/health")
                if idx < self.recovery_probes - 1:
                    await asyncio.sleep(self.recovery_interval_s)
            self._mark_stage_end(rec_entry)

        self.run_end_iso = utc_now_iso()
        self._write_evidence()
        return 1 if self.abort_reason else 0

    def _write_evidence(self) -> None:
        total_elapsed_s = round(time.monotonic() - self.run_start_mono, 2)

        plateau_summary = []
        for name, ps in self.plateau_stats.items():
            dur = max(0.001, (ps.end_ts or time.monotonic()) - ps.start_ts)
            plateau_summary.append(
                {
                    "plateau": name,
                    "target_vus": ps.target_vus,
                    "start_utc": ps.start_iso,
                    "end_utc": ps.end_iso,
                    "duration_s": round(dur, 2),
                    "unique_vus_making_requests": len(ps.unique_vus),
                    "requests": ps.requests,
                    "ok": ps.ok,
                    "errors": ps.errors,
                    "error_rate_pct": round((ps.errors / ps.requests) * 100.0, 3) if ps.requests else 0.0,
                    "rps": round(ps.requests / dur, 2),
                    "p50_ms": percentile(ps.latencies_ms, 50),
                    "p95_ms": percentile(ps.latencies_ms, 95),
                    "p99_ms": percentile(ps.latencies_ms, 99),
                    "max_ms": round(max(ps.latencies_ms), 2) if ps.latencies_ms else 0.0,
                    "peak_in_flight": ps.peak_in_flight,
                    "status_counts": dict(ps.status_counts),
                    "error_counts": dict(ps.error_counts),
                }
            )

        endpoint_summary = {}
        for ep_name, ep in self.endpoint_stats.items():
            lats = ep["latencies_ms"]
            reqs = ep["requests"]
            endpoint_summary[ep_name] = {
                "requests": reqs,
                "ok": ep["ok"],
                "errors": ep["errors"],
                "error_rate_pct": round((ep["errors"] / reqs) * 100.0, 3) if reqs else 0.0,
                "p50_ms": percentile(lats, 50),
                "p95_ms": percentile(lats, 95),
                "p99_ms": percentile(lats, 99),
            }

        health_by_phase: dict[str, dict[str, Any]] = {}
        for phase in ("pre", "during", "recovery"):
            rows = [r for r in self.health_rows if r["phase"] == phase]
            health_by_phase[phase] = {
                "probes": len(rows),
                "ok": sum(1 for r in rows if r["ok"]),
                "failed": sum(1 for r in rows if not r["ok"]),
                "p95_ms": percentile([r["latency_ms"] for r in rows], 95),
            }

        summary = {
            "mode": self.mode,
            "target_origin": self.base_url,
            "read_only": True,
            "start_utc": self.run_start_iso,
            "end_utc": self.run_end_iso,
            "total_elapsed_s": total_elapsed_s,
            "status": "aborted" if self.abort_reason else "completed",
            "abort_reason": self.abort_reason,
            "abort_utc": self.abort_iso,
            "config": {
                "max_rps": self.max_rps,
                "think_min_s": self.think_min,
                "think_max_s": self.think_max,
                "max_connections": self.max_connections,
                "request_timeout_s": self.req_timeout_s,
                "err_abort_pct": self.err_abort_pct,
                "err_abort_min_samples": self.err_abort_min_samples,
                "p95_abort_ms": self.p95_abort_ms,
                "p95_abort_ticks": self.p95_abort_ticks,
                "max_health_failures": self.max_health_failures,
                "seed": self.seed,
            },
            "overall": {
                "requests": self.total_requests,
                "ok": self.total_ok,
                "errors": self.total_errors,
                "error_rate_pct": round((self.total_errors / self.total_requests) * 100.0, 3)
                if self.total_requests
                else 0.0,
                "avg_rps": round(self.total_requests / max(0.001, total_elapsed_s), 2),
                "unique_vus_making_requests": len(self.all_unique_vus),
                "peak_in_flight": self.peak_in_flight,
                "p50_ms": percentile(self.all_latencies_ms, 50),
                "p95_ms": percentile(self.all_latencies_ms, 95),
                "p99_ms": percentile(self.all_latencies_ms, 99),
                "max_ms": round(max(self.all_latencies_ms), 2) if self.all_latencies_ms else 0.0,
                "status_counts": dict(self.status_counts),
                "error_counts": dict(self.error_counts),
            },
            "plateaus": plateau_summary,
            "endpoints": endpoint_summary,
            "health": health_by_phase,
            "stage_boundaries": self.stage_boundaries,
        }

        (self.out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        (self.out_dir / "stage_boundaries.json").write_text(
            json.dumps(self.stage_boundaries, indent=2) + "\n", encoding="utf-8"
        )

        ts_fields = [
            "ts_utc",
            "elapsed_s",
            "stage",
            "target_vus",
            "active_vus_in_bucket",
            "requests",
            "ok",
            "errors",
            "error_rate_pct",
            "rps",
            "p50_ms",
            "p95_ms",
            "p99_ms",
            "peak_in_flight",
            "rolling_20s_samples",
            "rolling_20s_err_pct",
            "rolling_20s_p95_ms",
        ]
        with (self.out_dir / "timeseries_5s.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=ts_fields)
            writer.writeheader()
            writer.writerows(self.timeseries_rows)

        h_fields = [
            "ts_utc",
            "phase",
            "stage",
            "endpoint",
            "status_code",
            "latency_ms",
            "ok",
            "postgres",
            "redis",
            "error",
        ]
        with (self.out_dir / "health_checks.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=h_fields)
            writer.writeheader()
            writer.writerows(self.health_rows)

        # Human-readable sanitized report
        lines = [
            f"# TickFlow Bounded Read-Only Load Test Report ({self.mode})",
            "",
            f"- **Target**: `{self.base_url}`",
            f"- **Window (UTC)**: `{self.run_start_iso}` -> `{self.run_end_iso}` ({total_elapsed_s}s)",
            f"- **Status**: `{summary['status']}`"
            + (f" (`{self.abort_reason}` at `{self.abort_iso}`)" if self.abort_reason else ""),
            f"- **Totals**: {self.total_requests} requests ({self.total_ok} ok, {self.total_errors} errors, "
            f"{summary['overall']['error_rate_pct']}% err), p95={summary['overall']['p95_ms']}ms, "
            f"p99={summary['overall']['p99_ms']}ms, peak_in_flight={self.peak_in_flight}, "
            f"unique_vus={len(self.all_unique_vus)}",
            "",
            "## Plateau Summary",
            "",
            "| Plateau | Target VUs | Unique VUs | Reqs | Errors | Err % | RPS | p95 (ms) | p99 (ms) | Peak In-Flight |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]
        for p in plateau_summary:
            lines.append(
                f"| `{p['plateau']}` | {p['target_vus']} | {p['unique_vus_making_requests']} | "
                f"{p['requests']} | {p['errors']} | {p['error_rate_pct']}% | {p['rps']} | "
                f"{p['p95_ms']} | {p['p99_ms']} | {p['peak_in_flight']} |"
            )

        lines.extend(
            [
                "",
                "## Health Probes",
                "",
                "| Phase | Probes | OK | Failed | p95 (ms) |",
                "|---|---:|---:|---:|---:|",
            ]
        )
        for phase in ("pre", "during", "recovery"):
            h = health_by_phase[phase]
            lines.append(f"| `{phase}` | {h['probes']} | {h['ok']} | {h['failed']} | {h['p95_ms']} |")

        (self.out_dir / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="TickFlow bounded read-only async load driver")
    parser.add_argument("--base-url", default=ALLOWED_ORIGIN, help="Target origin (locked to verified CloudFront URL)")
    parser.add_argument("--mode", choices=["smoke", "full"], default="smoke", help="smoke (default) or full (2000 VUs)")
    parser.add_argument("--go", action="store_true", help="Explicit confirmation required for --mode full")
    parser.add_argument("--max-rps", type=float, default=200.0, help="Global anti-burst RPS cap (default: 200)")
    parser.add_argument("--think-min", type=float, default=10.0, help="Min think time between GETs in seconds")
    parser.add_argument("--think-max", type=float, default=15.0, help="Max think time between GETs in seconds")
    parser.add_argument("--max-connections", type=int, default=400, help="Max TCP connections")
    parser.add_argument("--request-timeout", type=float, default=12.0, help="Per-request timeout seconds")
    parser.add_argument("--err-abort-pct", type=float, default=1.0, help="Rolling 20s error %% abort threshold")
    parser.add_argument("--err-abort-min-samples", type=int, default=100, help="Min rolling 20s samples before error abort")
    parser.add_argument("--p95-abort-ms", type=float, default=3000.0, help="Rolling 20s p95 ms abort threshold")
    parser.add_argument("--p95-abort-ticks", type=int, default=2, help="Consecutive 5s ticks of p95 > threshold to abort")
    parser.add_argument("--max-health-failures", type=int, default=2, help="Consecutive health check failures to abort")
    parser.add_argument("--recovery-probes", type=int, default=None, help="Post-load recovery health probe rounds")
    parser.add_argument("--recovery-interval", type=float, default=5.0, help="Seconds between recovery probes")
    parser.add_argument("--out-dir", default=None, help="Output directory for sanitized evidence")
    parser.add_argument("--seed", type=int, default=20261213, help="RNG seed for reproducibility")
    args = parser.parse_args()

    if args.mode == "full" and not args.go:
        raise SystemExit("REFUSED: --mode full requires explicit --go confirmation.")
    if args.max_rps > 200.0:
        raise SystemExit("REFUSED: --max-rps cannot exceed 200.0.")
    if args.think_min < 1.0 or args.think_max < args.think_min:
        raise SystemExit("REFUSED: invalid think time bounds.")
    if args.out_dir is None:
        args.out_dir = (
            "docs/evidence/load-2000/run/smoke"
            if args.mode == "smoke"
            else "docs/evidence/load-2000/run"
        )
    if args.recovery_probes is None:
        args.recovery_probes = 2 if args.mode == "smoke" else 6
    return args


def main() -> int:
    args = parse_args()
    driver = LoadDriver(args)
    return asyncio.run(driver.run())


if __name__ == "__main__":
    sys.exit(main())
