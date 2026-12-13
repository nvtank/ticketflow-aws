#!/usr/bin/env python3
"""
Evidence QA scanner and packager for docs/evidence/load-2000/.

Produces docs/evidence/TickFlow-load-2000.zip containing only allowlisted
evidence files (.pdf, .md, .csv, .json, .png) plus SHA256SUMS, excluding all
source scripts and credentials. Reports sensitive finding TYPES only (never
prints matched secret/PII values).

Usage:
  python3 scripts/perf/package-evidence.py --scan-only
  python3 scripts/perf/package-evidence.py --package --confirm-package
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import shutil
import sys
import tempfile
import zipfile
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
EVIDENCE_DIR = REPO_ROOT / "docs" / "evidence" / "load-2000"
DEFAULT_ZIP = REPO_ROOT / "docs" / "evidence" / "TickFlow-load-2000.zip"
SCRATCH_DIR = Path("/dev/shm/tick-preview")

ALLOWED_EXTENSIONS = {".pdf", ".md", ".csv", ".json", ".png"}
TEXT_SCAN_EXTENSIONS = {".md", ".csv", ".json"}
EXCLUDED_NAME_PATTERNS = (
    re.compile(r"(?i)^\.env"),
    re.compile(r"(?i)\.(py|cjs|mjs|js|ts|sh|ps1|bat|pem|key|tfvars|tfstate|tfplan)$"),
    re.compile(r"(?i)(secret|credential|password|token|private[_-]?key)"),
)

# Sensitive patterns: report category names ONLY, never print matched values.
SENSITIVE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("aws_arn_with_account_id", re.compile(r"arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d{12}:[^\s\"',}]+")),
    (
        "aws_account_id_field",
        re.compile(r"(?i)(?:account[_ -]?id|aws[_ -]?account)\"?\s*[:=]\s*\"?\d{12}\b"),
    ),
    ("aws_account_id_12digit", re.compile(r"\b\d{8}4773\b")),
    ("aws_access_key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    (
        "aws_secret_or_session",
        re.compile(r"(?i)\b(?:aws_secret_access_key|aws_session_token)\s*[:=]\s*[\"']?[A-Za-z0-9/+=]{16,}"),
    ),
    ("jwt_token", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")),
    ("bearer_token", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{12,}")),
    (
        "auth_or_origin_header_secret",
        re.compile(r"(?i)\b(?:x-tix-origin|set-cookie)\s*[:=]\s*[\"']?[^\s\"',}]{8,}"),
    ),
    ("private_key_block", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    (
        "connection_string_credential",
        re.compile(r"(?i)\b(?:postgres(?:ql)?|rediss?|mysql|mongodb)://[^/\s:@]+:[^@\s]+@"),
    ),
    (
        "password_or_secret_value",
        re.compile(
            r"(?i)\b(?:demo_password|jwt_secret|ticket_signing_key|payos_api_key|payos_checksum_key|client_secret)\s*[:=]\s*[\"']?(?!\[REDACTED|null|none|false|true|\"\"|'')[^\s\"',}]{6,}"
        ),
    ),
    ("email_address", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    (
        "local_filesystem_path",
        re.compile(
            r"(?:/home/[A-Za-z0-9._-]+(?:/[^\s\"',;)]*)?|/Users/[A-Za-z0-9._-]+(?:/[^\s\"',;)]*)?|/dev/shm/[A-Za-z0-9._-]+(?:/[^\s\"',;)]*)?|/root/[A-Za-z0-9._-]+(?:/[^\s\"',;)]*)?|[A-Za-z]:\\Users\\[^\s\"',;)]+)"
        ),
    ),
]


def is_allowed_file(rel_path: Path) -> tuple[bool, str]:
    name = rel_path.name
    if any(part.startswith(".") for part in rel_path.parts):
        return False, "hidden_path"
    if "__pycache__" in rel_path.parts:
        return False, "pycache"
    if name == "SHA256SUMS":
        return False, "generated_checksum_file"
    ext = rel_path.suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        return False, f"disallowed_ext:{ext or 'none'}"
    for pat in EXCLUDED_NAME_PATTERNS:
        if pat.search(name):
            return False, "excluded_name_pattern"
    return True, "ok"


def discover_files(evidence_dir: Path) -> tuple[list[Path], list[tuple[Path, str]]]:
    included: list[Path] = []
    excluded: list[tuple[Path, str]] = []
    for root, dirs, files in os.walk(evidence_dir):
        dirs.sort()
        for fname in sorted(files):
            full = Path(root) / fname
            rel = full.relative_to(evidence_dir)
            ok, reason = is_allowed_file(rel)
            if ok:
                included.append(rel)
            else:
                excluded.append((rel, reason))
    included.sort(key=lambda p: p.as_posix())
    excluded.sort(key=lambda item: item[0].as_posix())
    return included, excluded


def scan_bytes_for_sensitive(data: bytes, ext: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    if ext in TEXT_SCAN_EXTENSIONS:
        text = data.decode("utf-8", errors="replace")
    elif ext == ".pdf":
        # Scan extracted ASCII/UTF-8 strings in PDF bytes as a best-effort check
        text = data.decode("latin-1", errors="ignore")
    else:
        return counts

    for category, pattern in SENSITIVE_PATTERNS:
        matches = pattern.findall(text)
        if matches:
            counts[category] = len(matches)
    return counts


def check_missing_evidence(included: list[Path]) -> list[str]:
    rel_strs = {p.as_posix() for p in included}
    missing: list[str] = []

    top_md = [p for p in included if len(p.parts) == 1 and p.suffix.lower() == ".md"]
    top_pdf = [p for p in included if len(p.parts) == 1 and p.suffix.lower() == ".pdf"]
    if not top_md:
        missing.append("report_md (top-level *.md report)")
    if not top_pdf:
        missing.append("report_pdf (top-level *.pdf report)")

    required_exact = [
        "cloud/baseline.json",
        "cloud/baseline.md",
        "run/summary.json",
        "run/report.md",
        "run/timeseries_5s.csv",
        "run/health_checks.csv",
        "sockets/readiness-summary.json",
        "sockets/metrics-5s.csv",
        "sockets/stage-summary.csv",
        "sockets/summary.json",
        "sockets/summary.md",
    ]
    for req in required_exact:
        if req not in rel_strs:
            missing.append(f"required_file:{req}")

    cloud_post = [
        s
        for s in rel_strs
        if s.startswith("cloud/")
        and any(k in Path(s).name.lower() for k in ("post", "after", "final", "load", "recovery", "window-"))
    ]
    if not cloud_post:
        missing.append("cloud_post_run (cloud/*post*|*after*|*final*|*load*|*recovery*|window-* .json/.md)")

    for stage in ("baseline", "http", "milestone-100", "milestone-500", "milestone-1000", "milestone-1500", "milestone-2000"):
        has_png = any(s.startswith(f"monitor/{stage}-") and s.endswith(".png") for s in rel_strs)
        has_json = any(s.startswith(f"monitor/{stage}-") and s.endswith(".json") for s in rel_strs)
        if not has_png:
            missing.append(f"monitor_png:{stage}")
        if not has_json:
            missing.append(f"monitor_json:{stage}")

    monitor_post = [
        s
        for s in rel_strs
        if s.startswith("monitor/")
        and any(k in Path(s).name.lower() for k in ("post", "after", "final", "recovery"))
    ]
    if not monitor_post:
        missing.append("monitor_post_run (monitor/*post*|*after*|*final*|*recovery* .png/.json)")

    return missing


def run_qa_scan(evidence_dir: Path) -> tuple[list[Path], list[tuple[Path, str]], list[str], dict[str, dict[str, int]]]:
    included, excluded = discover_files(evidence_dir)
    missing = check_missing_evidence(included)
    findings_by_file: dict[str, dict[str, int]] = {}
    for rel in included:
        full = evidence_dir / rel
        data = full.read_bytes()
        hits = scan_bytes_for_sensitive(data, rel.suffix.lower())
        if hits:
            findings_by_file[rel.as_posix()] = hits
    return included, excluded, missing, findings_by_file


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_and_verify_zip(evidence_dir: Path, zip_path: Path, included: list[Path]) -> dict[str, object]:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = SCRATCH_DIR if SCRATCH_DIR.exists() else Path(tempfile.gettempdir())
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_zip = tmp_dir / f".{zip_path.name}.tmp"

    checksum_lines: list[str] = []
    expected_hashes: dict[str, str] = {}

    if tmp_zip.exists():
        tmp_zip.unlink()

    try:
        with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for rel in included:
                full = evidence_dir / rel
                data = full.read_bytes()
                digest = sha256_bytes(data)
                rel_posix = rel.as_posix()
                arcname = f"load-2000/{rel_posix}"
                zf.writestr(arcname, data)
                checksum_lines.append(f"{digest}  {rel_posix}")
                expected_hashes[rel_posix] = digest

            sha_content = ("\n".join(checksum_lines) + "\n").encode("utf-8")
            zf.writestr("load-2000/SHA256SUMS", sha_content)

        shutil.copyfile(tmp_zip, zip_path)
    finally:
        if tmp_zip.exists():
            tmp_zip.unlink()

    # Post-generation verification
    verify_errors: list[str] = []
    verified_count = 0
    zip_sensitive_hits: dict[str, dict[str, int]] = {}

    with zipfile.ZipFile(zip_path, "r") as zf:
        bad_member = zf.testzip()
        if bad_member is not None:
            verify_errors.append(f"crc_corrupt:{bad_member}")

        names = zf.namelist()
        if "load-2000/SHA256SUMS" not in names:
            verify_errors.append("missing_sha256sums_in_zip")
        else:
            parsed_sums: dict[str, str] = {}
            raw_sums = zf.read("load-2000/SHA256SUMS").decode("utf-8")
            for line in raw_sums.splitlines():
                if not line.strip():
                    continue
                parts = line.split("  ", 1)
                if len(parts) != 2:
                    verify_errors.append("malformed_sha256sums_line")
                    continue
                parsed_sums[parts[1]] = parts[0]

            archived_rel = sorted(
                n[len("load-2000/") :] for n in names if n != "load-2000/SHA256SUMS"
            )
            if sorted(parsed_sums.keys()) != archived_rel:
                verify_errors.append("sha256sums_file_list_mismatch")

            for rel_posix in archived_rel:
                ok, reason = is_allowed_file(Path(rel_posix))
                if not ok:
                    verify_errors.append(f"disallowed_archived_entry:{rel_posix}:{reason}")
                data = zf.read(f"load-2000/{rel_posix}")
                actual_hash = sha256_bytes(data)
                if parsed_sums.get(rel_posix) != actual_hash:
                    verify_errors.append(f"sha256_mismatch:{rel_posix}")
                else:
                    verified_count += 1
                hits = scan_bytes_for_sensitive(data, Path(rel_posix).suffix.lower())
                if hits:
                    zip_sensitive_hits[rel_posix] = hits

    return {
        "zip_path": str(zip_path),
        "zip_size_bytes": zip_path.stat().st_size,
        "included_files": len(included),
        "verified_checksums": verified_count,
        "verify_errors": verify_errors,
        "zip_sensitive_hits": zip_sensitive_hits,
    }


def print_qa_report(
    included: list[Path],
    excluded: list[tuple[Path, str]],
    missing: list[str],
    findings_by_file: dict[str, dict[str, int]],
) -> None:
    ext_counts: dict[str, int] = defaultdict(int)
    for p in included:
        ext_counts[p.suffix.lower()] += 1

    print("=== EVIDENCE QA SCAN (TYPES ONLY, NO VALUES) ===")
    print(f"Included allowlisted files: {len(included)} ({dict(sorted(ext_counts.items()))})")
    print(f"Excluded files (not packaged): {len(excluded)}")
    for rel, reason in excluded:
        print(f"  - EXCLUDE {rel.as_posix()} [{reason}]")

    print(f"Missing expected evidence items: {len(missing)}")
    for item in missing:
        print(f"  - MISSING {item}")

    total_types: dict[str, int] = defaultdict(int)
    for hits in findings_by_file.values():
        for k, v in hits.items():
            total_types[k] += v

    print(f"Files with sensitive-pattern matches: {len(findings_by_file)}")
    if total_types:
        print(f"Sensitive match counts by type: {dict(sorted(total_types.items()))}")
        for rel_posix, hits in sorted(findings_by_file.items()):
            print(f"  - SENSITIVE {rel_posix} -> {dict(sorted(hits.items()))}")
    else:
        print("Sensitive match counts by type: {} (CLEAN)")


def main() -> int:
    parser = argparse.ArgumentParser(description="QA scan and package TickFlow load-2000 evidence.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--scan-only", action="store_true", help="Run QA scan without creating zip.")
    mode.add_argument("--package", action="store_true", help="Package verified evidence zip.")
    parser.add_argument(
        "--confirm-package",
        action="store_true",
        help="Required explicit confirmation gate to generate docs/evidence/TickFlow-load-2000.zip.",
    )
    parser.add_argument(
        "--allow-incomplete",
        action="store_true",
        help="Allow packaging even if expected evidence items are missing.",
    )
    parser.add_argument(
        "--allow-sensitive",
        action="store_true",
        help="Not recommended: allow packaging despite sensitive-pattern findings.",
    )
    parser.add_argument("--evidence-dir", type=Path, default=EVIDENCE_DIR)
    parser.add_argument("--out-zip", type=Path, default=DEFAULT_ZIP)
    args = parser.parse_args()

    if not args.evidence_dir.is_dir():
        print(f"ERROR: evidence directory not found: {args.evidence_dir}", file=sys.stderr)
        return 2

    included, excluded, missing, findings_by_file = run_qa_scan(args.evidence_dir)
    print_qa_report(included, excluded, missing, findings_by_file)

    if args.scan_only:
        return 0

    if not args.confirm_package:
        print("ERROR: Refusing to package without explicit --confirm-package.", file=sys.stderr)
        return 2

    if findings_by_file and not args.allow_sensitive:
        print("ERROR: Sensitive findings detected; redact before packaging.", file=sys.stderr)
        return 1

    if missing and not args.allow_incomplete:
        print("ERROR: Missing expected evidence items; wait until complete before packaging.", file=sys.stderr)
        return 1

    result = build_and_verify_zip(args.evidence_dir, args.out_zip, included)
    print("=== ARCHIVE VERIFICATION ===")
    print(f"Archive size bytes: {result['zip_size_bytes']}")
    print(f"Included files: {result['included_files']}")
    print(f"Verified SHA256SUMS entries: {result['verified_checksums']}")
    print(f"Verification errors: {result['verify_errors']}")
    print(f"Sensitive findings in archive: {len(result['zip_sensitive_hits'])}")

    if result["verify_errors"] or (result["zip_sensitive_hits"] and not args.allow_sensitive):
        return 1
    print("PACKAGE VERIFY: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
