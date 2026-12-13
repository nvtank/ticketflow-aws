#!/usr/bin/env python3
"""
Evidence QA scanner, link verifier, and ZIP packager for docs/evidence/booking-2000/.

Produces docs/evidence/TickFlow-booking-2000.zip containing only allowlisted
evidence files (.pdf, .md, .csv, .json, .png) plus booking-2000/SHA256SUMS,
excluding all source scripts and credentials. Reports sensitive finding TYPES
only (never prints matched secret/PII values). Uses /dev/shm/tick-preview as
scratch directory.

Usage:
  python3 scripts/perf/booking-report-package.py --scan-only
  python3 scripts/perf/booking-report-package.py --package --confirm-package
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
EVIDENCE_DIR = REPO_ROOT / "docs" / "evidence" / "booking-2000"
DEFAULT_ZIP = REPO_ROOT / "docs" / "evidence" / "TickFlow-booking-2000.zip"
SCRATCH_DIR = Path("/dev/shm/tick-preview")

ALLOWED_EXTENSIONS = {".pdf", ".md", ".csv", ".json", ".png"}
TEXT_SCAN_EXTENSIONS = {".md", ".csv", ".json"}
REQUIRED_CATEGORIES = ("aws", "web", "queue", "room", "race", "funnel", "scale", "monitor")

EXCLUDED_NAME_PATTERNS = (
    re.compile(r"(?i)^\.env"),
    re.compile(r"(?i)\.(py|cjs|mjs|js|ts|sh|ps1|bat|pem|key|tfvars|tfstate|tfplan)$"),
    re.compile(r"(?i)(secret|credential|password|token|private[_-]?key)"),
)

# Sensitive patterns: report category names & counts ONLY, never print matched values.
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
    if not evidence_dir.exists():
        return included, excluded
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
        text = data.decode("latin-1", errors="ignore")
    else:
        return counts

    for category, pattern in SENSITIVE_PATTERNS:
        matches = pattern.findall(text)
        if matches:
            counts[category] = len(matches)
    return counts


def verify_markdown_links(evidence_dir: Path, included: list[Path]) -> list[str]:
    rel_set = {p.as_posix() for p in included}
    broken: list[str] = []
    link_re = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
    for rel in included:
        if len(rel.parts) == 1 and rel.suffix.lower() == ".md":
            text = (evidence_dir / rel).read_text(encoding="utf-8", errors="replace")
            for m in link_re.finditer(text):
                target = m.group(1).strip()
                if re.match(r"^(?:https?:|mailto:|#)", target, re.I):
                    continue
                clean = target.split("#", 1)[0].split("?", 1)[0]
                if clean not in rel_set and not (evidence_dir / clean).exists():
                    broken.append(f"{rel.as_posix()} -> {clean}")
    return broken


def check_missing_evidence(included: list[Path]) -> list[str]:
    rel_strs = {p.as_posix() for p in included}
    missing: list[str] = []

    top_md = [p for p in included if len(p.parts) == 1 and p.name.startswith("bao-cao") and p.suffix.lower() == ".md"]
    top_pdf = [p for p in included if len(p.parts) == 1 and p.name.startswith("bao-cao") and p.suffix.lower() == ".pdf"]
    if not top_md:
        missing.append("report_md (top-level bao-cao*.md)")
    if not top_pdf:
        missing.append("report_pdf (top-level bao-cao*.pdf)")

    required_exact = [
        "aws/baseline.json",
        "web/summary.json",
        "queue/summary.json",
        "room/summary.json",
        "race/race-load-evidence.json",
        "funnel/funnel-load-evidence.json",
        "scale/summary.json",
    ]
    for req in required_exact:
        if req not in rel_strs:
            missing.append(f"required_file:{req}")

    monitor_pngs = [s for s in rel_strs if s.startswith("monitor/") and s.endswith(".png")]
    if not monitor_pngs:
        missing.append("monitor_pngs (monitor/*.png)")

    return missing


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_and_verify_zip(evidence_dir: Path, zip_path: Path, included: list[Path]) -> dict[str, object]:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    tmp_zip = SCRATCH_DIR / f".{zip_path.name}.tmp"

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
                arcname = f"booking-2000/{rel_posix}"
                zf.writestr(arcname, data)
                checksum_lines.append(f"{digest}  {rel_posix}")
                expected_hashes[rel_posix] = digest

            sha_content = ("\n".join(checksum_lines) + "\n").encode("utf-8")
            zf.writestr("booking-2000/SHA256SUMS", sha_content)

        shutil.copyfile(tmp_zip, zip_path)
    finally:
        if tmp_zip.exists():
            tmp_zip.unlink()

    verify_errors: list[str] = []
    verified_count = 0
    zip_sensitive_hits: dict[str, dict[str, int]] = {}

    with zipfile.ZipFile(zip_path, "r") as zf:
        bad_member = zf.testzip()
        if bad_member is not None:
            verify_errors.append(f"crc_corrupt:{bad_member}")

        names = zf.namelist()
        if "booking-2000/SHA256SUMS" not in names:
            verify_errors.append("missing_sha256sums")
        else:
            sha_lines = zf.read("booking-2000/SHA256SUMS").decode("utf-8").splitlines()
            parsed: dict[str, str] = {}
            for line in sha_lines:
                if not line.strip():
                    continue
                digest, rel_posix = line.split("  ", 1)
                parsed[rel_posix] = digest
            if parsed != expected_hashes:
                verify_errors.append("sha256sums_manifest_mismatch")
            for rel_posix, digest in parsed.items():
                member = f"booking-2000/{rel_posix}"
                if member not in names:
                    verify_errors.append(f"missing_member:{member}")
                    continue
                data = zf.read(member)
                if sha256_bytes(data) != digest:
                    verify_errors.append(f"digest_mismatch:{member}")
                else:
                    verified_count += 1
                hits = scan_bytes_for_sensitive(data, Path(rel_posix).suffix.lower())
                if hits:
                    zip_sensitive_hits[rel_posix] = hits

    return {
        "zip_path": str(zip_path.relative_to(REPO_ROOT)),
        "zip_bytes": zip_path.stat().st_size,
        "entries_verified": verified_count,
        "verify_errors": verify_errors,
        "zip_sensitive_hits": zip_sensitive_hits,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="QA scanner and packager for docs/evidence/booking-2000/")
    parser.add_argument("--evidence-dir", type=Path, default=EVIDENCE_DIR)
    parser.add_argument("--zip-path", type=Path, default=DEFAULT_ZIP)
    parser.add_argument("--scan-only", action="store_true")
    parser.add_argument("--package", action="store_true")
    parser.add_argument("--confirm-package", action="store_true")
    parser.add_argument("--allow-missing", action="store_true")
    args = parser.parse_args()

    included, excluded = discover_files(args.evidence_dir)
    missing = check_missing_evidence(included)
    broken_links = verify_markdown_links(args.evidence_dir, included)

    findings_by_file: dict[str, dict[str, int]] = {}
    for rel in included:
        data = (args.evidence_dir / rel).read_bytes()
        hits = scan_bytes_for_sensitive(data, rel.suffix.lower())
        if hits:
            findings_by_file[rel.as_posix()] = hits

    report: dict[str, object] = {
        "evidence_dir": str(args.evidence_dir.relative_to(REPO_ROOT)),
        "included_count": len(included),
        "excluded_count": len(excluded),
        "excluded": [{"path": p.as_posix(), "reason": r} for p, r in excluded],
        "missing": missing,
        "broken_links": broken_links,
        "sensitive_findings": findings_by_file,
    }

    if args.package:
        if not args.confirm_package:
            print("ERROR: --package requires --confirm-package after GO.", file=sys.stderr)
            return 2
        if findings_by_file:
            print(json.dumps(report, indent=2, ensure_ascii=False))
            print("ERROR: Refusing to package because sensitive findings were detected.", file=sys.stderr)
            return 3
        if broken_links:
            print(json.dumps(report, indent=2, ensure_ascii=False))
            print("ERROR: Refusing to package because broken Markdown links were detected.", file=sys.stderr)
            return 4
        if missing and not args.allow_missing:
            print(json.dumps(report, indent=2, ensure_ascii=False))
            print("ERROR: Refusing to package because required evidence is missing.", file=sys.stderr)
            return 5
        pkg_result = build_and_verify_zip(args.evidence_dir, args.zip_path, included)
        report["package"] = pkg_result
        print(json.dumps(report, indent=2, ensure_ascii=False))
        if pkg_result["verify_errors"] or pkg_result["zip_sensitive_hits"]:
            return 6
        return 0

    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
