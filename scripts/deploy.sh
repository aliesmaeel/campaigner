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
php artisan optimize:clear
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan storage:link 2>/dev/null || true

echo "==> Frontend"
cd "$ROOT/frontend"
npm ci
export REACT_APP_API_URL="${REACT_APP_API_URL:?Set REACT_APP_API_URL, e.g. https://swiftcampaign.cloud/api}"
npm run build

DEPLOY_INFO="$ROOT/frontend/build/deploy-version.txt"
{
  echo "deployed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "commit=$(git rev-parse HEAD)"
  echo "message=$(git log -1 --format=%s)"
} > "$DEPLOY_INFO"
echo "==> Frontend build"
echo "    index:  $ROOT/frontend/build/index.html ($(stat -c '%y' "$ROOT/frontend/build/index.html" 2>/dev/null || stat -f '%Sm' "$ROOT/frontend/build/index.html"))"
echo "    marker: $DEPLOY_INFO"
cat "$DEPLOY_INFO"

echo "==> Done. Nginx document root must be: $ROOT/frontend/build"
