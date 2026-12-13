#!/usr/bin/env bash
set -euo pipefail

# Safe isolated Vitest integration runner for local-only disposable test infra:
# - PostgreSQL: 127.0.0.1:55432/tixflow_test (tmpfs)
# - Redis:      127.0.0.1:56379
# - Node 24 via ~/.nvm
# - No .env loading, no AWS credentials, no DB reset
# - PAYMENT_PROVIDER=disabled by default (fixture overrides via NestJS providerOverride
#   still work; pass --fixture-mock-payment to opt into PAYMENT_PROVIDER=mock)
# - Forwards TIXFLOW_PERF (defaults to 1 under scripts/perf/)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

SCRATCH_ROOT="/dev/shm/tick-preview"
ISOLATED_DIR="${SCRATCH_ROOT}/isolated"
mkdir -p "${ISOLATED_DIR}" "${SCRATCH_ROOT}/tmp" "${SCRATCH_ROOT}/cache"

usage() {
  cat <<'EOF' >&2
Usage:
  scripts/perf/isolated.sh [--fixture-mock-payment] <vitest-test-file> [vitest-args...]

Examples:
  scripts/perf/isolated.sh apps/api/test/booking.integration.test.ts
  TIXFLOW_PERF=1 scripts/perf/isolated.sh apps/api/test/room-load.integration.test.ts --reporter=verbose
  scripts/perf/isolated.sh --fixture-mock-payment apps/api/test/payments.integration.test.ts

Options:
  --fixture-mock-payment   Set PAYMENT_PROVIDER=mock for fixture-backed payment tests
                           (default: disabled; NestJS providerOverride fixtures work either way)
  -h, --help               Show this help
EOF
}

ALLOW_MOCK_PAYMENT="${ISOLATED_ALLOW_MOCK_PAYMENT:-0}"
TEST_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --fixture-mock-payment)
      ALLOW_MOCK_PAYMENT="1"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      TEST_ARGS+=("$1")
      shift
      ;;
  esac
done

if [[ ${#TEST_ARGS[@]} -eq 0 ]]; then
  echo "Error: specify at least one vitest integration test file." >&2
  usage
  exit 2
fi

# Resolve Node 24 from ~/.nvm if current node is not v24.x
CURRENT_NODE_MAJOR=""
if command -v node >/dev/null 2>&1; then
  CURRENT_NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)"
fi

if [[ "${CURRENT_NODE_MAJOR}" != "24" ]]; then
  NVM_ROOT="${NVM_DIR:-${HOME}/.nvm}"
  NODE24_BIN=""
  if [[ -d "${NVM_ROOT}/versions/node" ]]; then
    NODE24_DIR="$(ls -1d "${NVM_ROOT}/versions/node"/v24.* 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "${NODE24_DIR}" && -x "${NODE24_DIR}/bin/node" ]]; then
      NODE24_BIN="${NODE24_DIR}/bin"
    fi
  fi
  if [[ -z "${NODE24_BIN}" ]]; then
    echo "Error: Node 24 not found on PATH or under ${NVM_ROOT}/versions/node." >&2
    exit 1
  fi
  export PATH="${NODE24_BIN}:${PATH}"
fi

# Verify local-only target guardrails if caller supplied TEST_DATABASE_URL / TEST_REDIS_URL
EXPECTED_DB_URL="postgresql://tixflow_test:tixflow_test_only@127.0.0.1:55432/tixflow_test"
EXPECTED_REDIS_URL="redis://127.0.0.1:56379"

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  case "${TEST_DATABASE_URL}" in
    postgresql://*@127.0.0.1:55432/tixflow_test|postgresql://*@localhost:55432/tixflow_test) ;;
    *)
      echo "Error: refusing non-isolated TEST_DATABASE_URL (must target localhost/127.0.0.1:55432/tixflow_test)." >&2
      exit 1
      ;;
  esac
fi

if [[ -n "${TEST_REDIS_URL:-}" ]]; then
  case "${TEST_REDIS_URL}" in
    redis://127.0.0.1:56379|redis://127.0.0.1:56379/*|redis://localhost:56379|redis://localhost:56379/*) ;;
    *)
      echo "Error: refusing non-isolated TEST_REDIS_URL (must target localhost/127.0.0.1:56379)." >&2
      exit 1
      ;;
  esac
fi

# Strip cloud, real payment, and external provider variables
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_PROFILE AWS_DEFAULT_PROFILE
unset AWS_REGION AWS_DEFAULT_REGION AWS_ENDPOINT_URL AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE
unset PAYOS_CLIENT_ID PAYOS_API_KEY PAYOS_CHECKSUM_KEY
unset EMAIL_API_KEY EMAIL_FROM SMTP_URL RESEND_API_KEY GOOGLE_CLIENT_ID

# Pre-flight TCP check for isolated Postgres (55432) and Redis (56379)
node -e '
  const net = require("node:net");
  const check = (port, name) => new Promise((resolve, reject) => {
    const s = net.createConnection({ host: "127.0.0.1", port }, () => { s.end(); resolve(); });
    s.setTimeout(2000, () => { s.destroy(); reject(new Error(name + " on 127.0.0.1:" + port + " timed out")); });
    s.on("error", () => reject(new Error(name + " on 127.0.0.1:" + port + " is not reachable")));
  });
  Promise.all([check(55432, "Isolated Postgres"), check(56379, "Isolated Redis")])
    .catch((err) => { console.error("Error:", err.message); process.exit(1); });
'

# Use local NixOS Prisma schema-engine if present
if [[ -z "${PRISMA_SCHEMA_ENGINE_BINARY:-}" && -x "${REPO_ROOT}/.local/schema-engine" ]]; then
  export PRISMA_SCHEMA_ENGINE_BINARY="${REPO_ROOT}/.local/schema-engine"
fi

PAYMENT_MODE="disabled"
if [[ "${ALLOW_MOCK_PAYMENT}" == "1" ]]; then
  PAYMENT_MODE="mock"
fi

FORWARD_TIXFLOW_PERF="${TIXFLOW_PERF:-1}"

# Write disposable Vitest config to /dev/shm scratch (disk tight on /)
CONFIG_FILE="${ISOLATED_DIR}/vitest.isolated.config.mjs"
cat > "${CONFIG_FILE}" <<EOF
export default {
  root: ${REPO_ROOT@Q},
  test: {
    include: ['**/*.{test,spec}.{ts,mts,cts,js,mjs,cjs}'],
    environment: 'node',
    maxWorkers: 1,
    testTimeout: Number(process.env.ISOLATED_TEST_TIMEOUT_MS || 60000),
    hookTimeout: Number(process.env.ISOLATED_HOOK_TIMEOUT_MS || 30000),
    env: {
      NODE_ENV: 'test',
      TIXFLOW_PERF: process.env.TIXFLOW_PERF ?? '1',
      NOTIFICATION_INTERVAL_MS: '0',
      EMAIL_PROVIDER: 'disabled',
      GOOGLE_CLIENT_ID: '',
      PAYMENT_PROVIDER: process.env.ISOLATED_PAYMENT_PROVIDER ?? 'disabled',
      PAYOS_CLIENT_ID: '',
      PAYOS_API_KEY: '',
      PAYOS_CHECKSUM_KEY: '',
      TICKET_SIGNING_KEY: 'test-only-persistent-ticket-signing-key-for-isolated-database-2026',
      PAYMENT_RECONCILE_INTERVAL_MS: '0',
      HOLD_RECONCILE_INTERVAL_MS: '0',
      SOCKET_REDIS_ADAPTER: 'true',
      DATABASE_URL: process.env.TEST_DATABASE_URL || '${EXPECTED_DB_URL}',
      REDIS_URL: process.env.TEST_REDIS_URL || '${EXPECTED_REDIS_URL}',
      CORS_ORIGINS: 'http://localhost:3000,http://127.0.0.1:3000',
      JWT_SECRET: 'test-only-authentication-secret-for-local-integration-tests-2026',
    },
  },
};
EOF

export NODE_ENV="test"
export TMPDIR="${SCRATCH_ROOT}/tmp"
export XDG_CACHE_HOME="${SCRATCH_ROOT}/cache"
export TIXFLOW_PERF="${FORWARD_TIXFLOW_PERF}"
export ISOLATED_PAYMENT_PROVIDER="${PAYMENT_MODE}"
export PAYMENT_PROVIDER="${PAYMENT_MODE}"
export TEST_DATABASE_URL="${TEST_DATABASE_URL:-${EXPECTED_DB_URL}}"
export DATABASE_URL="${TEST_DATABASE_URL}"
export TEST_REDIS_URL="${TEST_REDIS_URL:-${EXPECTED_REDIS_URL}}"
export REDIS_URL="${TEST_REDIS_URL}"

cd "${REPO_ROOT}"
exec pnpm exec vitest run --config "${CONFIG_FILE}" "${TEST_ARGS[@]}"
