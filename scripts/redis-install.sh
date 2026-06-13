#!/usr/bin/env bash
set -euo pipefail

PREFIX="${HOME}/.local"
BIN_DIR="${PREFIX}/bin"
DATA_DIR="${PREFIX}/redis-data"
BUILD_DIR="/tmp/redis-stable"

mkdir -p "${BIN_DIR}" "${DATA_DIR}"

if [[ -x "${BIN_DIR}/redis-server" ]]; then
  echo "Redis already installed at ${BIN_DIR}/redis-server"
  "${BIN_DIR}/redis-server" --version
  exit 0
fi

echo "Downloading and building Redis (no sudo required)..."
cd /tmp
curl -fsSL https://download.redis.io/redis-stable.tar.gz -o redis-stable.tar.gz
tar xzf redis-stable.tar.gz
cd "${BUILD_DIR}"
make -j"$(nproc)" BUILD_TLS=no

cp "${BUILD_DIR}/src/redis-server" "${BUILD_DIR}/src/redis-cli" "${BIN_DIR}/"
chmod +x "${BIN_DIR}/redis-server" "${BIN_DIR}/redis-cli"

echo "Installed:"
"${BIN_DIR}/redis-server" --version
echo "Start with: scripts/redis-start.sh"
