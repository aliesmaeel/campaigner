# SwiftCampaign — Full App Description

**Public brand:** [SwiftCampaign](https://swiftcampaign.net)  
**Repo / internal name:** Campaigner  
**Operator:** Sophion Ltd (`info@sophion.co.uk`)

---

## What it is

SwiftCampaign is a focused email-marketing SaaS for **SMBs, marketing teams, and independent creators**. It lets customers grow opted-in audiences, design professional emails in a drag-and-drop editor, send via **Amazon SES**, and track opens/clicks — without the complexity and opaque pricing of larger ESPs (Mailchimp-class capabilities, simpler UX).

**Positioning:** UK-built email marketing platform with transparent plans, workspace collaboration, and SES-backed deliverability.

---

## Architecture (high level)

```mermaid
flowchart LR
  Browser["React SPA"] --> API["Laravel API Sanctum"]
  API --> MySQL[(MySQL)]
  API --> Queue["Jobs Redis or DB Horizon"]
  Queue --> SES["AWS SES"]
  SES --> SNS["SNS webhooks"]
  SNS --> API
  API --> Stripe["Stripe billing"]
  Public["Forms Zapier Unsub GDPR"] --> API
```

| Layer | Tech |
|--------|------|
| Frontend | React 18 SPA (CRA), React Router 7, axios, styled-components, Easy Email + MJML |
| Backend | PHP 8.3, Laravel 13, Sanctum, Socialite (Google) |
| Mail | AWS SES + SNS (bounces, complaints, opens, clicks) |
| Billing | Stripe (Checkout, subscriptions, invoices) |
| Data / jobs | MySQL; database or Redis queues + Horizon |
| Multi-tenant | Workspaces with RBAC |

---

## Access model

| Actor | Access |
|--------|--------|
| **Anonymous** | Marketing site, signup/login, public forms, unsub, GDPR self-service, demo bootstrap |
| **Authenticated user** | Own account + workspaces they belong to |
| **Workspace owner** | Full workspace permissions; can delete workspace |
| **Workspace admin** | Nearly all perms (default excludes `billing.write`) |
| **Workspace member** | Read-mostly defaults; custom permission overrides supported |
| **Super admin** | Platform console (`/admin/*`); bypasses workspace membership checks |
| **Demo user** | Short-lived sandbox; read-only; separate demo DB; daily reset |

Permissions cover contacts, tags, segments, campaigns, newsletters, test emails, reports, templates, members, integrations, GDPR, billing, sending domains, usage, imports, etc. Catalog: [`backend/app/Support/Permissions.php`](../backend/app/Support/Permissions.php).

---

## Feature inventory

### 1. Marketing site & acquisition

- Homepage with product sections (who we are, features, forms, newsletters, designs, pricing)
- SEO landing (`/email-campaigns`), About, Privacy, Refund policy
- Plan picker (monthly/annual) → signup with optional `?plan=`
- Live demo (`/demo`) — no signup; sandbox workspace
- Contact-us inbox (public form → admin)
- Cookie consent, dark/light theme
- Crawler-friendly SEO HTML shells + admin-managed meta/OG

### 2. Authentication & account

- Email/password signup & login (email verification required)
- Google OAuth
- Forgot / reset password
- Profile edit + change password
- Presence heartbeat (used by admin “online” view)

### 3. Workspaces & team

- Multi-workspace accounts (plan-limited)
- Invite members by email; accept via `/invite?token=`
- Roles: owner / admin / member
- Fine-grained permission overrides per member
- Remove members; revoke pending invites

### 4. Contacts & audience

- Contact CRUD: email, name, phone, DOB, notes, custom fields, subscribe state
- Tags (name, color, description)
- Behavioral **segments** with rule trees: campaign engagement, engagement windows, subscribed-recently, tags (match all/any)
- Bulk ops: tag, status change, move across workspaces, delete
- CSV/XLSX import (async, chunked; ~75k row limit) with column mapping
- **Contact divide** — split a list into N tagged segments (A/B-style list splits)
- Manual unsubscribe; suppression awareness for sends

### 5. Campaigns (one-shot blasts)

Four-step editor: **Details → Design → Audience → Review**

- From/reply identity; draft/edit/delete
- Audience: all contacts / tags / segments
- Drag-and-drop Easy Email (MJML), starter & pro templates, HTML import
- Send now or schedule (timezone-aware); scheduler dispatches due sends
- **A/B testing:** subject-line split and/or send-time split
- Preview HTML, audience count, duplicate, relaunch (e.g. to non-openers)
- Queued chunked SES sends with pacing / quota awareness
- Engagement reports: delivered / open / click / bounce / unsub; link breakdown; CSV export

### 6. Test emails

- Same editor flow as campaigns, flagged as tests
- Manual recipient list (small cap, e.g. max 10)
- Separate test-email reports; excluded from main campaign reporting UX

### 7. Newsletters (recurring)

- Recurring schedule: frequency, day-of-week/month, send time, timezone
- Same design/audience tooling as campaigns
- Optional **RSS-to-email** content source: digest of new feed items (max 10), auto-send on schedule, skip when nothing new
- Pause / resume / send-now
- Per-run reports and engagement export
- Minute scheduler: `newsletters:dispatch-due`

### 8. Templates & assets

- Saved email templates (HTML/JSON)
- Starter / pro gallery
- Hosted image uploads for emails (`EmailAsset`)

### 9. Email infrastructure (SES)

- Account-level **sending domain** verification + DNS guidance
- Default sender name/email constrained to verified domain
- SNS webhooks for bounce, complaint, delivery, open, click
- Global **email suppressions** on hard bounce / complaint / unsub
- Optional MXToolbox enrichment for SPF/DKIM/DMARC
- Optional SES click-tracking domain
- Sending-domain banner in UI before send

### 10. Forms, API & automation

- Workspace **API keys** (rate limits, IP allowlist, field mapping, submission tags)
- Public form submissions → upsert contact + consent
- Public contacts webhook (**Zapier**-friendly)
- Field-mapping suggest, recent submissions, embed snippet
- **Form lifecycle emails** — multi-step delayed drip after submit
- Workspace rate-limit dashboard; platform-wide form RL for admins

### 10b. Landing pages

- Hosted pages on `{pages_subdomain}.pages.swiftcampaign.net/{slug}`
- Simple ordered-block editor: hero, text, image, form, button
- Starters: “Join the list”, “Lead magnet / waitlist”
- Publish/unpublish; thank-you message or redirect
- Public submit → contact upsert + optional tags (GDPR-aware); no embed API key on the page
- Permissions: `pages.read` / `pages.write` / `pages.delete`

### 11. Billing & plans (Stripe)

- Public plan catalog (Free → higher tiers; monthly/annual)
- Stripe Checkout + confirm; invoices list
- Usage quotas: workspaces & contacts remain hard-capped; emails/month hard-capped by default
- Optional **pay-as-you-go email overage** (`payg_enabled`): soft-cap past included emails with Stripe invoice items, optional spend cap, threshold alerts
- Cancel at period end, reactivate, cancel scheduled downgrade
- Scheduled plan-change + overage reconciliation (hourly)
- Super-admin plan CRUD + Stripe product/price sync + overage price management
- Subscription is **account-scoped**, not per-workspace

### 12. GDPR & compliance

- Public self-service data **access** and **delete** request flows
- Workspace GDPR settings (consent requirement, consent text, privacy URL)
- Privacy policy versioning; data-request inbox (list/deny)
- Retention policies (daily cron auto-delete by rules)
- Consent recording from forms; GDPR audit log + compliance checklist
- Signed public unsubscribe links (campaign / newsletter / contact / test)

### 13. Demo mode

- `POST /demo/bootstrap` mints short-lived Sanctum token + sandbox workspace
- Read-only middleware; billing/profile/admin blocked
- Daily reseeds (`demo:reset`)

### 14. Onboarding & UX polish

- Guided tours (workspaces, sidebar, contacts, campaigns, templates)
- Usage quota strip in app chrome
- Demo banner with deep links into sample content

### 15. Super-admin platform console

Under `/admin/*` for `is_super_admin`:

| Area | Capabilities |
|------|----------------|
| **Operations** | Workspaces, platform users (promote/demote, password, presence), contact transfer between workspaces, Horizon/queue ops, deliverability metrics, email usage, resubscribe risk review, simulator contacts |
| **Contacts / GTM** | Site contact inbox, enterprise proposal preview builder |
| **Marketing** | Global/page SEO + OG images |
| **Billing & finance** | Plans + Stripe sync, PAYG overage prices/review, subscriptions/invoices, AWS Cost Explorer |

CLI: `admin:promote`, SES provisioning, demo helpers, SEO render, Stripe branding sync.

---

## What is intentionally not in the product

- No SMS, no LLM/AI features
- No native Shopify/Woo apps (Zapier/API deferred that need)
- No custom domains for landing pages yet (workspace subdomain hosting shipped; see roadmap)
- No RSS-to-email or multi-ESP failover yet (see roadmap)

---

## Roadmap gaps

See [`strategic_opportunity_backlog.md`](strategic_opportunity_backlog.md) (local-only; gitignored).

Notable backlog items relative to competitors: team-invite email reliability, annual billing polish, backup ESP, custom domains for landing pages, RSS-to-email. Several former gaps are already shipped (behavioral segments, Zapier/API sync, A/B in product, interactive demo, pay-as-you-go email overages, simple landing page builder).

---

## Typical user journey

1. Sign up (or try `/demo`) → create workspace
2. Verify sending domain under Email setup
3. Import contacts / build tags & segments
4. Design campaign or newsletter in Easy Email → choose audience → send or schedule
5. Watch engagement reports; relaunch as needed
6. Optionally embed forms / Zapier, invite teammates, upgrade plan via Stripe

---

## Key entry points in the repo

| Purpose | Path |
|---------|------|
| Product copy / SEO | [`frontend/src/constants/site.js`](../frontend/src/constants/site.js) |
| App routes | [`frontend/src/App.js`](../frontend/src/App.js) |
| Permissions | [`backend/app/Support/Permissions.php`](../backend/app/Support/Permissions.php) |
| Ops / setup | [`README.md`](../README.md) |
| Pitch / proposal | [`docs/proposal/`](proposal/) |
