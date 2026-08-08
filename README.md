# Campaigner

Email-marketing SaaS (**SwiftCampaign**). **Laravel 13** API (`backend/`) + **React 19 (CRA)** SPA (`frontend/`). MySQL, AWS SES for sending, S3 optional for storage.

**Product overview (all features):** [`docs/app_description.md`](docs/app_description.md)

This README is a **production-deploy checklist** as much as a setup guide — it captures the things that are easy to forget and have already bitten in dev.

---

## Stack

| Layer       | Tech                                                          |
|-------------|---------------------------------------------------------------|
| Backend     | PHP 8.3, Laravel 13, Sanctum (token auth), Queue (database)   |
| Frontend    | React 19, react-scripts 5 (CRA), react-router 7, axios, xlsx  |
| Database    | MySQL                                                         |
| Cache/Queue | Database driver (no Redis required, but supported)            |
| Mail        | AWS SES (`MAIL_MAILER=ses`)                                   |
| Storage     | Local disk for uploads (`storage/app/public`)                 |
| Imports     | phpoffice/phpspreadsheet, streamed in 500-row chunks          |

---

## Local development

```bash
# Backend
cd backend
composer install
cp .env.example .env
php artisan key:generate
# edit .env — set DB_*, AWS_*, MAIL_FROM_ADDRESS
php artisan migrate
php artisan storage:link
php artisan serve            # http://localhost:8000

# Queue worker — REQUIRED, see "Queue worker" below
php artisan queue:work --tries=1 --timeout=3600

# Frontend
cd ../frontend
npm install
npm start                    # http://localhost:3000
```

One-shot dev: `cd backend && composer dev` runs `artisan serve`, `queue:listen`, `pail`, and `npm run dev` together (the `npm run dev` script doesn't exist in `frontend/package.json` — use `npm start` instead, or add a `dev` alias).

### Bootstrap a super admin

```bash
cd backend
php artisan admin:promote your@email.com           # grant
php artisan admin:promote your@email.com --demote  # revoke
```

The super admin can then manage workspaces, promote/demote other admins, and edit any user's profile/password from `/admin` in the UI.

---

## Queue worker — MUST RUN

`ProcessContactImport implements ShouldQueue` and `QUEUE_CONNECTION=database`. Dispatching only inserts into the `jobs` table — **nothing happens until a worker picks it up**. Symptoms when missing: imports stay `pending` forever, no rows ever appear.

In production, run under supervisor/systemd:

```ini
; /etc/supervisor/conf.d/campaigner-worker.conf
[program:campaigner-worker]
process_name=%(program_name)s_%(process_num)02d
command=php /var/www/campaigner/backend/artisan queue:work --tries=1 --timeout=3600 --sleep=2
autostart=true
autorestart=true
user=www-data
numprocs=2
stopwaitsecs=3700
```

Alternatives (dev only): set `QUEUE_CONNECTION=sync` to run jobs inline with the HTTP request — fine for tiny CSVs, blocks the request for large XLSX (75k row limit).

Diagnose backlog:
```bash
php artisan tinker --execute="echo DB::table('jobs')->count();"
php artisan queue:failed
tail -f storage/logs/laravel.log
```

---

## Monitoring — Horizon + Pulse

- **Horizon** (`/horizon`) — queue workers, failed jobs. Open from Admin → Monitoring → Horizon.
- **Pulse** (`/pulse`) — slow requests/jobs/queries, exceptions, usage. Open from Admin → Monitoring → Pulse.
- Inline queue stats live under Admin → Monitoring → Queue.

Horizon runs two supervisors: **`supervisor-default`** (`default` queue — webhooks, MXToolbox, imports; prod max 3 processes) and **`supervisor-mail`** (`mail` queue — `SendBlast` / `SendBlastChunk`; prod max 4). After deploy, run `php artisan horizon:terminate` so both supervisors reload. During large sends, SES SNS still hits PHP-FPM briefly for signature checks; keep `pm.max_children` modest so idle workers do not inflate memory.

Both dashboards require a **super-admin** web session (the SPA issues a one-time launch URL). Logging out of the SPA also hits `/admin/queue/end-monitoring-session` to clear that cookie (proxied with your existing `location ^~ /admin/queue` block). Run migrations so Pulse tables exist (`php artisan migrate`). Keep the scheduler running so `pulse:check` (every minute) and `horizon:snapshot` fire:

```bash
# cron (production)
* * * * * cd /var/www/campaigner/backend && php artisan schedule:run >> /dev/null 2>&1
```

Disable recording in tests via `PULSE_ENABLED=false` (already set in `phpunit.xml`).

---

## Environment variables

Required in `backend/.env`:

```
APP_NAME=Campaigner
APP_ENV=production           # change from "local"
APP_DEBUG=false              # never true in prod
APP_URL=https://your-domain.com
APP_KEY=                     # php artisan key:generate

DB_CONNECTION=mysql
DB_HOST=...
DB_DATABASE=campaigner
DB_USERNAME=...
DB_PASSWORD=...

QUEUE_CONNECTION=database    # or redis if you wire it
SESSION_DRIVER=database
CACHE_STORE=database

# Mail (AWS SES)
MAIL_MAILER=ses
MAIL_FROM_ADDRESS="noreply@your-domain.com"
MAIL_FROM_NAME="Campaigner"

AWS_ACCESS_KEY_ID=...        # PREFER IAM role on EC2/ECS — see Security
AWS_SECRET_ACCESS_KEY=...
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=                  # set if uploads go to S3

# Sanctum
SANCTUM_STATEFUL_DOMAINS=your-domain.com
SESSION_DOMAIN=.your-domain.com
```

---

## Frontend → backend URL

The frontend currently has `http://localhost:8000/api` hardcoded in ~40 places (grep `localhost:8000` under `frontend/src`). **Before production, replace these with a single config:**

```js
// frontend/src/config.js
export const API = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';
```

Then set `REACT_APP_API_URL=https://api.your-domain.com/api` at build time and `npm run build`. CRA bakes env vars in at build time — you can't change them after the build.

---

## Production deploy checklist

- [ ] `APP_DEBUG=false`, `APP_ENV=production`
- [ ] `php artisan config:cache && php artisan route:cache && php artisan view:cache`
- [ ] `php artisan migrate --force`
- [ ] `php artisan storage:link`
- [ ] Storage/logs writable by web user: `chown -R www-data:www-data storage bootstrap/cache`
- [ ] Queue worker running under supervisor (see above)
- [ ] Scheduler cron running (`schedule:run`) for Pulse (`pulse:check`) and Horizon snapshots
- [ ] Frontend `REACT_APP_API_URL` set, then `npm run build` → serve `frontend/build/` via nginx/Apache
- [ ] After frontend build, run `php artisan seo:render-html` (included in `scripts/deploy.sh`) so admin SEO appears in raw HTML
- [ ] Nginx SPA fallback serves per-path shells: `try_files $uri $uri/ $uri/index.html /index.html;`
- [ ] HTTPS terminated at the load balancer / nginx — Sanctum requires same-site cookies over HTTPS in prod
- [ ] SES sandbox lifted + sender domain verified (otherwise sends silently fail to non-verified recipients)
- [ ] Rotate AWS keys if any were committed; prefer IAM instance role
- [ ] CORS: `config/cors.php` allows your frontend domain; `SANCTUM_STATEFUL_DOMAINS` matches
- [ ] Backups: dump MySQL nightly, retain at least 7 days
- [ ] Log rotation on `storage/logs/laravel.log`
- [ ] Disable user signup if this is a closed-beta — currently `POST /api/auth/signup` is public

### Nginx (frontend static + per-path SEO shells)

Document root: `frontend/build/` (see `scripts/deploy.sh`). Admin SEO is baked into `index.html` files by `php artisan seo:render-html` after each build and whenever SEO is saved in admin.

```nginx
root /var/www/campaigner/frontend/build;

location / {
  try_files $uri $uri/ $uri/index.html /index.html;
}
```

`$uri/index.html` serves path-specific shells (e.g. `build/about/index.html` for `/about`) so View Page Source and crawlers see the correct meta tags before React loads.

Optional env: `FRONTEND_BUILD_PATH` in `backend/.env` if the build directory is not `../frontend/build` relative to Laravel.

### Nginx (hosted landing pages — `*.pages.swiftcampaign.net`)

Landing pages are **server-rendered by Laravel**, not the React SPA. Point the wildcard host at the Laravel `public/` directory (same app as the API).

DNS: `*.pages.swiftcampaign.net` → your load balancer / server. Issue a wildcard TLS cert for `*.pages.swiftcampaign.net`.

```nginx
# Example server block for pages hosts only
server {
  server_name *.pages.swiftcampaign.net;
  root /var/www/campaigner/backend/public;

  location / {
    try_files $uri $uri/ /index.php?$query_string;
  }

  location ~ \.php$ {
    include fastcgi_params;
    fastcgi_pass unix:/run/php/php8.3-fpm.sock; # adjust
    fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
  }
}
```

Env on the API host:

```
PAGES_DOMAIN=pages.swiftcampaign.net
PAGES_SCHEME=https
PUBLIC_API_URL=https://swiftcampaign.net   # form submit fetch target
```

Local: set `PAGES_DOMAIN=pages.localhost` and `PAGES_SCHEME=http`, map `*.pages.localhost` to `127.0.0.1`. The React app stays on `localhost:3000` (editor only). Published page URLs use the Laravel host/port from `APP_URL` (or `PAGES_PORT`), e.g. `http://{workspace-subdomain}.pages.localhost:8000/join` while `php artisan serve` is running.

### Custom domains for landing pages (CNAME + Certbot)

Workspaces can attach one custom hostname (e.g. `pages.yourbrand.com`). Flow:

1. Customer adds a **CNAME** → `{pages_subdomain}.pages.swiftcampaign.net`
2. App verifies DNS (`POST .../pages-domain/check`)
3. If `PAGES_SSL_ENABLED=true`, a queued job runs **Certbot** (`--nginx`), writes an nginx snippet under `PAGES_NGINX_SNIPPET_PATH`, and reloads nginx
4. If SSL is disabled (local/dev), DNS verify marks the domain **active** without Certbot

See [docs/nginx-pages-custom-domain.conf.example](docs/nginx-pages-custom-domain.conf.example).

Production env extras:

```
PAGES_SSL_ENABLED=true
PAGES_CERTBOT_BIN=certbot
PAGES_NGINX_SNIPPET_PATH=/etc/nginx/sites-enabled/pages-custom
PAGES_NGINX_RELOAD_CMD=sudo nginx -s reload
PAGES_WEBROOT=/var/www/campaigner/backend/public
PAGES_PHP_FPM_SOCK=unix:/run/php/php8.3-fpm.sock
# Or TCP (CloudPanel-style): PAGES_PHP_FPM_SOCK=127.0.0.1:20008
```

Grant the app deploy user permission to write the snippet directory and run Certbot + nginx reload (e.g. sudoers). Include the snippet directory from the main nginx config (`include /etc/nginx/sites-enabled/pages-custom/*.conf;`).

---

## Security — read before pushing public

1. **AWS keys in `backend/.env`**. Real `AKIA…` keys live there. The file is gitignored, but if it ever leaks, rotate immediately in IAM. In production, **use an IAM role attached to the instance/task** instead of long-lived keys.
2. **Super admin self-demote** is blocked, but a super admin can delete other super admins — keep at least two.
3. **Password resets**: `POST /api/auth/forgot-password` uses Laravel's default mailer — requires SES to be working and sender verified, otherwise the email is silently dropped.
4. **Permission middleware**: every workspace-scoped endpoint is gated by `workspace.permission:*`. New endpoints must include the relevant permission key — see `App\Support\Permissions`.

---

## Project structure

```
backend/
  app/
    Http/Controllers/        # AdminController, AuthController, ContactImportController, ...
    Jobs/ProcessContactImport.php   # the import job — needs the queue worker
    Console/Commands/Admin/PromoteUser.php   # php artisan admin:promote
    Support/Permissions.php  # canonical list of permission keys
  routes/api.php             # all API routes (Sanctum-guarded except /auth/*)
  database/migrations/

frontend/
  public/
    favicon.svg              # brand mark (FaBullhorn, #2563eb)
    index.html               # title "Campaigner"
  src/
    pages/                   # AdminPanel, Campaigns, Contacts, Workspaces, ...
    components/Layout.js     # sidebar + topbar shell
    App.css                  # design system: glassmorphism, Poppins + Open Sans
```

---

## Common gotchas

| Symptom                                    | Cause                                                  |
|--------------------------------------------|--------------------------------------------------------|
| Import stuck at "Processing rows…" forever | No `queue:work` running                                |
| Login works, but `/api/auth/me` 401s       | Token not sent — check `Authorization: Bearer …`       |
| Favicon won't update after change          | Browser cache — hard-refresh or open `/favicon.svg`    |
| Emails silently not delivered              | SES sandbox or unverified `MAIL_FROM_ADDRESS`          |
| 419 on POST after deploy                   | Sanctum / `SESSION_DOMAIN` / CORS mismatch with domain |
| `storage/app/public/...` 404               | Forgot `php artisan storage:link`                      |
| Frontend hits `localhost:8000` in prod     | `REACT_APP_API_URL` not set at build time              |

---

## Tests

Backend Feature and Unit tests run with PHPUnit (MySQL `campaigner_testing`):

```bash
cd backend
php artisan test
# or: composer test
```

**Convention:** Prefer Laravel Feature (HTTP) tests per domain under `backend/tests/Feature/`, using helpers on `Tests\TestCase` (`createUserWithWorkspace`, `actingAsUser`, `enableSending`, factories for Workspace/Contact/Campaign). Cover happy path, workspace isolation / permissions, and 1–2 critical edges. Mock external APIs (Stripe, SES SNS signatures); call processors/jobs directly when signature verification is out of scope. Unit tests stay for pure logic (attribution, STO, trigger match).

CI runs `php artisan test` on the backend job. Frontend tests are CRA defaults (`npm test`) and are not currently maintained.
