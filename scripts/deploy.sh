#!/usr/bin/env bash
# Run on the server after git pull (manually or from GitHub Actions).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Backend"
cd backend
composer install --no-dev --optimize-autoloader --no-interaction
if [[ ! -f .env ]]; then
  echo "Missing backend/.env — copy .env.example and configure DB, APP_URL, AWS, etc."
  exit 1
fi
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan storage:link 2>/dev/null || true

echo "==> Frontend"
cd "$ROOT/frontend"
npm ci
export REACT_APP_API_URL="${REACT_APP_API_URL:?Set REACT_APP_API_URL, e.g. https://mailcampaign.cloud/api}"
npm run build

echo "==> Done. Serve frontend/build and point the web root for API to backend/public"
