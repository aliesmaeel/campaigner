#!/usr/bin/env bash
set -euo pipefail

REDIS_BIN="${HOME}/.local/bin/redis-server"
REDIS_CLI="${HOME}/.local/bin/redis-cli"
REDIS_DIR="${HOME}/.local/redis-data"

mkdir -p "${REDIS_DIR}"

if [[ ! -x "${REDIS_BIN}" ]]; then
  echo "Redis not installed. Run scripts/redis-install.sh first." >&2
  exit 1
fi

if "${REDIS_CLI}" ping >/dev/null 2>&1; then
  echo "Redis is already running."
  exit 0
fi

"${REDIS_BIN}" \
  --daemonize yes \
  --port 6379 \
  --bind 127.0.0.1 \
  --dir "${REDIS_DIR}" \
  --logfile "${REDIS_DIR}/redis.log" \
  --pidfile "${REDIS_DIR}/redis.pid"

sleep 1
"${REDIS_CLI}" ping
echo "Redis started on 127.0.0.1:6379"
