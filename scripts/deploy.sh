#!/usr/bin/env bash
# Run on the server after git pull (manually or from GitHub Actions).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Git"
echo "    path:   $ROOT"
echo "    branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
echo "    commit: $(git rev-parse --short HEAD) $(git log -1 --format='%s')"
echo "    remote: $(git remote get-url origin 2>/dev/null || echo 'no origin')"

echo "==> Backend"
cd backend
composer install --no-dev --optimize-autoloader --no-interaction
if [[ ! -f .env ]]; then
  echo "Missing backend/.env — copy .env.example and configure DB, APP_URL, AWS, etc."
  exit 1
fi
php artisan migrate --force

# OAuth signing keys for the MCP server. Gitignored, so a fresh server has none
# and every /mcp request would 500. Idempotent: skipped once they exist.
if [ ! -f storage/oauth-private.key ]; then
  php artisan passport:keys --no-interaction
  # passport:keys writes the private key 0600, readable only by whoever ran
  # this script. If that is not the PHP-FPM user, every /mcp request dies with
  # 'Key path ... does not exist or is not readable'. storage/ already has the
  # right ownership, so copy it.
  chown --reference=storage storage/oauth-private.key storage/oauth-public.key 2>/dev/null || true
fi

php artisan optimize:clear
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan storage:link 2>/dev/null || true

echo "==> Frontend"
cd "$ROOT/frontend"
npm ci
export REACT_APP_API_URL="${REACT_APP_API_URL:?Set REACT_APP_API_URL, e.g. https://swiftcampaign.net/api}"

mkdir -p "$ROOT/frontend/releases"
RELEASE_DIR="$ROOT/frontend/releases/$(date -u +%Y%m%d%H%M%S)"
BUILD_PATH="$RELEASE_DIR" npm run build

cd "$ROOT/backend"
FRONTEND_BUILD_PATH="$RELEASE_DIR" php artisan seo:render-html

DEPLOY_INFO="$RELEASE_DIR/deploy-version.txt"
{
  echo "deployed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "commit=$(git rev-parse HEAD)"
  echo "message=$(git log -1 --format=%s)"
} > "$DEPLOY_INFO"

# First run only: build/ is a real dir from the old in-place scheme; make it a symlink.
if [ -d "$ROOT/frontend/build" ] && [ ! -L "$ROOT/frontend/build" ]; then
  rm -rf "$ROOT/frontend/build"
fi

# Atomic swap: nginx docroot ($ROOT/frontend/build) always points at a complete build.
ln -sfn "$RELEASE_DIR" "$ROOT/frontend/build.tmp"
mv -Tf "$ROOT/frontend/build.tmp" "$ROOT/frontend/build"

# Keep the 3 most recent releases.
ls -1dt "$ROOT/frontend/releases"/*/ 2>/dev/null | tail -n +4 | xargs -r rm -rf

echo "==> Frontend build"
echo "    release: $RELEASE_DIR"
echo "    live:    $ROOT/frontend/build -> $(readlink "$ROOT/frontend/build")"
cat "$DEPLOY_INFO"

echo "==> Done. Nginx document root must be: $ROOT/frontend/build"
