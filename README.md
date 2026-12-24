# SwiftCampaign

**SwiftCampaign** is a multi-tenant email-marketing SaaS for small businesses, creators, and marketing teams.

One line: workspaces, opted-in contacts, drag-and-drop campaigns, and Amazon SES delivery — with tracking, automations, billing, and admin in one product.

| | |
|---|---|
| **Product** | [swiftcampaign.net](https://swiftcampaign.net) |
| **Legal entity** | Sophion Ltd (UK) |
| **Repo layout** | `backend/` (Laravel API) · `frontend/` (React SPA) |

**For:** teams who need SES-backed sending, workspaces, and GDPR/ops tooling without stitching five vendors.  
**Not for:** transactional-only mail APIs or pure ESP white-label resellers.

---

## Contents

1. [What it does](#what-it-does)
2. [Core features](#core-features)
3. [Architecture](#architecture)
4. [Repository layout](#repository-layout)
5. [Local development](#local-development)
6. [Queue workers](#queue-workers--must-run)
7. [Environment](#environment-high-level)
8. [Production notes](#production-notes)
9. [Security](#security-highlights)
10. [Tests](#tests)
11. [Docs & scripts](#docs--scripts)
12. [Common gotchas](#common-gotchas)

---

## What it does

Typical flow:

1. Sign up (email/password or Google) and start a free trial
2. Create a **workspace** and verify a **sending domain** on SES
3. Import contacts (CSV/XLSX) or capture via forms, API, Zapier/Make, or landing pages
4. Design emails with the visual editor (Easy Email / MJML)
5. Send or schedule **campaigns**, recurring **newsletters**, or **test emails**
6. Measure opens, clicks, bounces, and complaints; automate follow-ups with workflows and form drips

Free-tier defaults (no paid plan): **1 workspace**, **100 contacts**, **500 emails/month**. Paid plans raise or remove caps; optional **PAYG overage** meters extra sends.

---

## Core features

### Email & campaigns

- **Campaigns** — compose, preview, schedule, send; chunked blasts via Horizon
- **Editor** — Easy Email + MJML; templates and image assets
- **A/B testing** — subject or send-time variants with report comparison
- **STO** — deliver in a window based on when contacts usually open
- **Newsletters** — weekly/monthly cadence; optional RSS-to-email (skip unchanged feeds)
- **Test emails** — QA sends without counting as full campaigns
- **Pro template gallery** — curated designs; admin publish/retire

### Audience

- **Contacts** — create, search, tag, export; email/name/phone normalization
- **Imports** — streamed PhpSpreadsheet import, queued in chunks (~500 rows)
- **Tags, segments, suppressions** — behavioral audiences; bounce/complaint/unsubscribe from SES SNS
- **Contact divide / transfer** — split or move lists between workspaces (ops)

### Capture & automation

- **Form embed** — field mapping, rate limits, GDPR consent; lifecycle drips after submit
- **Behavior workflows** — triggers (tag, open/click, …), waits, conditions, send/tag actions
- **API keys & webhooks** — Zapier, Make, n8n, Shopify, WooCommerce, etc.
- **MCP server** — `/mcp` lets Claude, ChatGPT, Cursor and other MCP clients read reports, manage contacts and draft/send campaigns with the user's own permissions (OAuth 2.1)
- **Landing pages** — `{subdomain}.pages.swiftcampaign.net/{slug}`; optional custom domain + Certbot SSL
- **Purchase events** — ecommerce-style attribution

### Analytics & assistant

- **Engagement reports** — delivery, opens, clicks, per-link stats, engager lists, PDF export
- **Workspace assistant** — NL Q&A over billing/campaigns/reports (Gemini or heuristic)
- **Deliverability** — domain health / MXToolbox-backed SPF, DKIM, DMARC checks

### Account, team & compliance

- **Workspaces** — multi-workspace accounts; invitation membership
- **Permissions** — contacts, campaigns, billing, GDPR, integrations (`App\Support\Permissions`)
- **Billing** — Stripe (monthly/annual), invoices, cancel, usage dashboard; PAYG overage metering
- **Sales / referral** — dashboard and commission attribution
- **GDPR** — retention, consent, DSARs, per-workspace privacy policy, audit log
- **Demo mode** — public `/demo` sandbox (isolated demo DB)

### Platform admin

Super admins (`php artisan admin:promote`) use `/admin` for users/workspaces, plans & overage, SEO, finance, SES usage, Horizon/Pulse, proposals, simulator contacts, and more.

---

## Architecture

```
┌─────────────────┐     Sanctum / Bearer      ┌──────────────────────┐
│  React SPA      │ ─────────────────────────► │  Laravel 13 API      │
│  (CRA, :3000)   │                            │  (PHP 8.3, :8000)   │
└─────────────────┘                            └──────────┬───────────┘
                                                          │
                    ┌─────────────────────────────────────┼──────────────────┐
                    │ MySQL          Redis/Horizon        │ AWS SES + SNS    │
                    │ (app + demo)   (queues: default,    │ (send + events)  │
                    │                mail)                │ Stripe webhooks  │
                    └─────────────────────────────────────┴──────────────────┘
```

| Layer | Tech |
|-------|------|
| Backend | PHP 8.3, Laravel 13, Sanctum, Horizon, Pulse |
| Frontend | React 18, CRA (`react-scripts` 5), React Router 7, axios, Easy Email, xlsx |
| Database | MySQL (SQLite OK for local skeleton; production uses MySQL) |
| Queue | Redis + Horizon (`default` + `mail`); database driver also works |
| Mail | AWS SES (`MAIL_MAILER=ses`); SNS for bounce/complaint/delivery |
| Payments | Stripe (Checkout, Customer Portal, webhooks) |
| Storage | Local `storage/app/public` (optional S3) |
| Auth | Email/password + Google OAuth (Socialite); workspace API keys |

**Hosted landing pages** are server-rendered by Laravel (not the SPA). Point `*.pages.swiftcampaign.net` at `backend/public`.

### Critical paths (code)

| Flow | Start here |
|------|------------|
| Blast send | [`SendBlast`](backend/app/Jobs/SendBlast.php) → [`SendBlastChunk`](backend/app/Jobs/SendBlastChunk.php) |
| SES events → suppressions | [`SesWebhookController`](backend/app/Http/Controllers/SesWebhookController.php) → [`SesWebhookProcessor`](backend/app/Services/SesWebhookProcessor.php) |
| Billing / Stripe | [`SubscriptionController`](backend/app/Http/Controllers/SubscriptionController.php) |
| Plan caps | [`PlanLimits`](backend/app/Support/PlanLimits.php) |
| Workspace authz | [`WorkspacePermission`](backend/app/Http/Middleware/WorkspacePermission.php) |
| MCP server | [`routes/ai.php`](backend/routes/ai.php) → [`SwiftCampaignServer`](backend/app/Mcp/Servers/SwiftCampaignServer.php) → `app/Mcp/Tools/*` |

---

## Repository layout

```
campaigner/
├── backend/                 # Laravel API, jobs, SES/Stripe webhooks, page hosting
│   ├── app/Http/Controllers/
│   ├── app/Jobs/            # imports, SendBlast*, workflows, SES webhooks, SSL
│   ├── app/Services/        # SES, PAYG, GDPR, engagement, DNS, assistant, …
│   ├── app/Support/         # Permissions, PlanLimits, segment rules, …
│   ├── routes/api.php
│   └── database/migrations/
├── frontend/                # Marketing site + authenticated app
│   ├── src/pages/
│   ├── src/email-editor/
│   └── public/
├── docs/
│   ├── proposal/            # Enterprise HTML proposal
│   └── iam/                 # AWS IAM notes
├── scripts/                 # deploy.sh, dev-start/stop, redis helpers
├── start-project            # one-shot local bootstrap
└── stop-project
```

---

## Local development

### Prerequisites

- PHP 8.3+, Composer, Node.js 18+, MySQL (or SQLite for smoke tests)
- Redis recommended for Horizon (`QUEUE_CONNECTION=redis`)
- AWS SES credentials **or** `MAIL_MAILER=log` for non-sending local work

### Quick start

```bash
./start-project
# Frontend  http://localhost:3000
# Backend   http://127.0.0.1:8000
# Horizon   http://127.0.0.1:8000/horizon
# Stop with ./stop-project
```

`./start-project` runs [`scripts/dev-start.sh`](scripts/dev-start.sh) (API, queue, frontend; ngrok when configured). Logs land in `.dev-logs/`. It does **not** start `ses:consume-events`; leave `SES_SQS_QUEUE_URL` empty locally so this machine cannot consume production SES events.

Amazon SES delivery, open, click, bounce, and complaint events currently go to production. To exercise those locally after a send exists:

```bash
cd backend
php artisan ses:simulate-event delivery --send=123
php artisan ses:simulate-event open --send=123
php artisan ses:simulate-event click --send=123 --link=https://example.com
```

### Minimum env to actually send mail

Copy `backend/.env.example` → `backend/.env`, then set at least:

| Need | Variables |
|------|-----------|
| App URLs | `APP_URL`, `FRONTEND_URL`, `APP_KEY` |
| Database | `DB_*` |
| Queue | `QUEUE_CONNECTION=redis`, `REDIS_*` (and run Horizon) |
| SES send | `MAIL_MAILER=ses`, `AWS_*`, verified domain / `MAIL_FROM_ADDRESS` |
| Bounce handling | `SES_SNS_TOPIC_ARN`, `SES_CONFIG_SET_PREFIX` (plus public webhook URL). Production also sets `SES_SQS_QUEUE_URL` for the poller. |

Local without SES: `MAIL_MAILER=log` — mail is written to the log, not delivered.

### Manual setup

```bash
# Backend
cd backend
composer install
cp .env.example .env
php artisan key:generate
# Edit .env — DB_*, AWS_*, MAIL_*, Stripe, REDIS_* as needed
php artisan migrate
php artisan storage:link
php artisan serve

# Queue — REQUIRED for imports, blasts, workflows, webhooks
php artisan horizon
# or: php artisan queue:work --tries=1 --timeout=3600

# Scheduler (Pulse / Horizon snapshots / newsletter cadence)
# * * * * * php artisan schedule:run

# Frontend
cd ../frontend
npm install
npm start
```

### Super admin

```bash
cd backend
php artisan admin:promote your@email.com
php artisan admin:promote your@email.com --demote
```

### Frontend API URL

Prefer `frontend/src/config.js` / `REACT_APP_API_URL` at **build** time:

```bash
REACT_APP_API_URL=https://api.your-domain.com/api npm run build
```

CRA bakes env vars at build time — they cannot change after the build.

---

## Queue workers — must run

Async work: contact imports, blast sends (`SendBlast` / `SendBlastChunk`), SES webhooks, workflows, form drips, MXToolbox refresh, custom-domain SSL.

| Supervisor | Queue | Workload |
|------------|-------|----------|
| `supervisor-default` | `default` | webhooks, MXToolbox, imports, workflows |
| `supervisor-mail` | `mail` | campaign/newsletter blasts |
| `ses:consume-events` | SQS `swiftcampaign-ses-events` | SES opens/clicks/bounces via SNS→SQS; separate from Horizon |

After deploy: `php artisan horizon:terminate` so workers reload. Keep the scheduler cron for `pulse:check` and `horizon:snapshot`.

```bash
php artisan tinker --execute="echo DB::table('jobs')->count();"
php artisan queue:failed
tail -f storage/logs/laravel.log
```

Symptom of a missing worker: imports stuck at **pending** / “Processing rows…”.

---

## Environment (high level)

Common `backend/.env` groups — full list and comments in [`backend/.env.example`](backend/.env.example):

| Area | Variables |
|------|-----------|
| App | `APP_URL`, `FRONTEND_URL`, `APP_KEY`, `APP_DEBUG=false` in prod |
| DB | `DB_*` (+ optional `DB_DEMO_DATABASE` for `/demo`) |
| Queue | `QUEUE_CONNECTION=redis`, `REDIS_*`, `REDIS_QUEUE_RETRY_AFTER` |
| Mail / SES | `MAIL_MAILER=ses`, `AWS_*`, `SES_SNS_TOPIC_ARN`, `SES_CONFIG_SET_PREFIX`, `SES_SQS_QUEUE_URL` (production poller; leave empty locally) |
| Stripe | keys + webhook secret (see Subscription controller / config) |
| Pages | `PAGES_DOMAIN`, `PAGES_SCHEME`, `PUBLIC_API_URL`, optional Certbot vars |
| Assistant | `ASSISTANT_DRIVER`, `GEMINI_API_KEY` |
| DNS checks | `MXTOOLBOX_API_KEY`, `DNS_CHECK_RESOLVER` |
| Demo | `DEMO_ENABLED`, `DEMO_USER_EMAIL`, `DEMO_WORKSPACE_SLUG` |
| PAYG | `PAYG_INVOICE_ENABLED`, `PAYG_INVOICE_USER_IDS` |

---

## MCP server (AI assistants)

SwiftCampaign exposes a remote [Model Context Protocol](https://modelcontextprotocol.io) server at **`/mcp`** (Streamable HTTP) so customers can connect Claude, ChatGPT, Cursor, VS Code, etc. to their workspaces. Users find the address under **Workspace → Integrations → AI assistant (MCP)**.

| Piece | Where |
|-------|-------|
| Server + tools | [`app/Mcp/Servers/SwiftCampaignServer.php`](backend/app/Mcp/Servers/SwiftCampaignServer.php), [`app/Mcp/Tools/`](backend/app/Mcp/Tools/) |
| Routes | [`routes/ai.php`](backend/routes/ai.php) — `Mcp::oauthRoutes()` + `Mcp::web('/mcp')` behind `auth:api` (Passport) and `mcp.scope` |
| Workspace authz | [`app/Mcp/Concerns/ResolvesWorkspace.php`](backend/app/Mcp/Concerns/ResolvesWorkspace.php) — same owner/member/permission rules as the REST API |
| OAuth | Passport 13 issues tokens (`mcp:use` scope); `laravel/mcp` provides RFC 9728/8414 discovery and dynamic client registration at `POST /oauth/register` |
| Consent page | [`resources/views/mcp/authorize.blade.php`](backend/resources/views/mcp/authorize.blade.php) |

**Tools:** `list_workspaces`, `list_tags`, `list_contacts`, `create_contact`, `list_campaigns`, `get_campaign_report`, `create_campaign`, `send_campaign` (destructive; requires `confirm: true`, runs `CampaignSendGuard::blockReason`).

**Sign-in bridge.** Passport's `/oauth/authorize` needs a web session on the API host, but users sign in through the SPA. Guests are bounced to `FRONTEND_URL/login?return=/oauth/authorize?…`; after login the SPA calls `POST /api/auth/web-session`, receives a one-time URL (`/oauth/web-session?launch=…`) that logs the `web` guard in and redirects back to the authorize page. Same pattern as the Horizon/Pulse launch links.

**Setup (once per environment):**

```bash
cd backend
php artisan passport:keys          # storage/oauth-*.key (gitignored)
php artisan migrate                # oauth_* tables
```

**nginx — required.** The public vhost serves the React build, so unknown paths
resolve to `index.html`; only `/api/`, `/horizon`, `/pulse`, `/livewire` and
`/admin/*` are proxied to Laravel on `:8080`. Three more prefixes must be added
or the endpoint is unreachable (a POST to `/mcp` returns nginx's own **405**,
which AI clients report as "Connect to the server — Not found"):

| Prefix | Serves |
|--------|--------|
| `/mcp` | the MCP endpoint (needs `proxy_buffering off` for streamed replies) |
| `/oauth` | Passport authorize/token, `POST /oauth/register`, and the sign-in bridge |
| `/.well-known/oauth-` | RFC 9728 / 8414 discovery — must be at the origin root |

Copy the blocks from [`scripts/nginx-mcp.conf`](scripts/nginx-mcp.conf), then
`nginx -t && systemctl reload nginx`. The `.well-known` block is deliberately
scoped to `oauth-` so ACME challenges still reach certbot.

The two browser-facing OAuth routes are `/oauth/sign-in` (named `login`, where
Laravel sends guests) and `/oauth/web-session`. They live under `/oauth`, not
`/login` and `/auth/*`, because the SPA owns those paths on a single-origin
deploy — nginx would serve the React login page and the flow would be lost.

`APP_URL` must be the public API origin — it is the OAuth issuer and the `resource` in protected-resource metadata. Locally, hosted clients (Claude.ai, ChatGPT) cannot reach `localhost`; use the ngrok URL from `./start-project`. Redirect URIs accepted at registration are governed by `config/mcp.php` (`redirect_domains`, `custom_schemes`).

---

## Production notes

- Cache config/routes/views; `php artisan migrate --force`; `storage:link`
- Run Horizon under supervisor/systemd; cron for `schedule:run`
- Run the SES SQS poller under supervisor (`php artisan ses:consume-events`). Do not start this poller locally against the production queue.
- Build frontend with `REACT_APP_API_URL` / `REACT_APP_SITE_URL`, then `php artisan seo:render-html` (also in [`scripts/deploy.sh`](scripts/deploy.sh))
- Nginx SPA: `try_files $uri $uri/ $uri/index.html /index.html;`
- Pages hosts: Laravel `public/` + wildcard TLS for `*.pages.swiftcampaign.net`
- Custom domains: CNAME → workspace pages subdomain → DNS verify → Certbot when `PAGES_SSL_ENABLED=true`
- Prefer IAM roles over long-lived AWS keys; keep SES out of sandbox and domains verified
- Align CORS + `SANCTUM_STATEFUL_DOMAINS` / `SESSION_DOMAIN` with the real frontend origin

```ini
[program:campaigner-horizon]
command=php /var/www/campaigner/backend/artisan horizon
autostart=true
autorestart=true
user=www-data
stopwaitsecs=3900

[program:campaigner-ses-events]
command=php /var/www/campaigner/backend/artisan ses:consume-events
autostart=true
autorestart=true
user=www-data
stopwaitsecs=30
```

SES publishes opens, clicks, bounces, and deliveries to the `ses-events` SNS topic. Production keeps the HTTPS webhook during cutover and also subscribes SQS (`SES_SQS_QUEUE_URL`). The poller long-polls up to 10 messages, records them through the same processor as the webhook, and deletes a message only after a successful write. Duplicate SNS/SQS deliveries are ignored via `ses_event_receipts`. Local `./start-project` must leave `SES_SQS_QUEUE_URL` empty so a laptop cannot consume production events.

IAM for the queue is in [`docs/iam/`](docs/iam/). After the policy is attached: `php artisan ses:provision-event-queue`.

---

## Security highlights

- Workspace endpoints gated by `workspace.permission:*` — new routes must declare the right permission key
- SES SNS and Stripe webhooks verify signatures; do not expose unsigned handlers
- Password reset and invitations need a working mailer + verified sender
- Super-admin self-demote is blocked; keep more than one super admin in production
- Never commit `.env` or AWS/Stripe secrets

---

## Tests

```bash
cd backend
php artisan test   # or: composer test
```

Prefer Feature (HTTP) tests under `backend/tests/Feature/`, using `Tests\TestCase` helpers (`createUserWithWorkspace`, `actingAsUser`, factories). Mock Stripe/SES. Unit tests cover pure logic (attribution, STO, triggers). CI runs backend PHPUnit; frontend CRA tests are not the primary suite.

---

## Docs & scripts

| Path | Purpose |
|------|---------|
| [`docs/proposal/`](docs/proposal/) | Enterprise proposal HTML (also Admin → Proposal) |
| [`docs/iam/`](docs/iam/) | AWS IAM guidance |
| [`scripts/deploy.sh`](scripts/deploy.sh) | Post-pull deploy steps |
| [`scripts/dev-start.sh`](scripts/dev-start.sh) / `dev-stop.sh` | Local process orchestration |
| [`scripts/embed-example.html`](scripts/embed-example.html) | Form embed example |

---

## Common gotchas

| Symptom | Likely cause |
|---------|----------------|
| Import stuck forever | No Horizon / `queue:work` |
| Emails never arrive | SES sandbox or unverified domain/`MAIL_FROM_ADDRESS` |
| 419 after deploy | Sanctum / session domain / CORS mismatch |
| Storage 404 | Missing `php artisan storage:link` |
| Prod SPA still hits localhost | `REACT_APP_API_URL` not set at build |
| Long sends fail mid-run | `REDIS_QUEUE_RETRY_AFTER` shorter than job timeout |

---

## License / ownership

Proprietary product of **Sophion Ltd**. Nested `backend/README.md` and `frontend/README.md` are framework boilerplate — **this file is the source of truth** for the application.
