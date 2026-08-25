# SwiftCampaign — product description

**SwiftCampaign** is a multi-tenant email-marketing SaaS for small businesses, creators, and marketing teams. The live product is [swiftcampaign.net](https://swiftcampaign.net), owned by **Sophion Ltd (UK)**.

You create a workspace, import opted-in contacts, design emails in a drag-and-drop editor, and send campaigns, newsletters, and automations through **Amazon SES**. Tracking, billing, team permissions, landing pages, and GDPR tools live in the same product.

It is built for teams that want SES-backed sending, workspaces, and compliance tooling without stitching several vendors together. It is not a transactional-mail API or a white-label ESP reseller.

Typical path: sign up (email/password or Google) → create a workspace → verify a sending domain → import contacts → design and send.

**Free-tier defaults** (no paid plan): 1 workspace, 100 contacts, 500 emails/month. Paid plans raise or remove those caps; optional **pay-as-you-go overage** meters extra sends.

---

## Marketing site (public)

- Homepage with live pricing from the database, feature tour, design gallery, and contact form
- Live **demo** (`/demo`) — isolated sandbox, no signup
- Signup with **14-day trial**, no credit card required
- Login, forgot/reset password, Google OAuth
- Accept workspace invitations
- About, privacy policy, refund policy
- Dedicated `/email-campaigns` SEO landing page
- Cookie consent, SEO (titles, OG images, JSON-LD) managed from admin
- Public website **chat assistant** for product/pricing questions (no account access)

---

## Accounts, workspaces, and teams

- Email/password auth, email verification, Google OAuth
- Profile: name, email, password change
- **Workspaces** — isolated audiences, campaigns, and settings; accounts can own multiple workspaces (plan-capped)
- Invite members by email; pending invites can be revoked
- Per-member **CRUD permissions** across contacts, tags, segments, imports, campaigns, newsletters, test emails, reports, assistant, templates, members, integrations, landing pages, GDPR, billing, sending domain, workspaces, and usage
- Dark/light theme
- First-send **checklist** (create workspace → verify domain → add contacts → send test → first campaign)
- Page-level onboarding tours
- Presence heartbeat so admins can see who is online

---

## Email setup and deliverability

- One **sending domain per account**, verified on AWS SES
- DNS records for domain ownership, **SPF, DKIM, DMARC**
- MXToolbox-backed health checks and a sender-health badge
- Default from-name, from-email, reply-to
- SES SNS webhooks for delivery, bounce, and complaint
- **Suppressions**: hard bounce and complaint never get mail again; reactivation is guarded
- **Soft-bounce cool-down**: repeated transient bounces get a temporary suppression (admin-configurable)
- Workspace **list hygiene**: recent suppressions, bounce/complaint counts, export inactive/suppressed
- Sends are blocked until the domain is verified, with inline explanation next to Send

---

## Audience (contacts)

- Contacts with email, first/last name, phone, date of birth, notes, custom fields, subscribe/unsubscribe timestamps
- Search, create, edit, export
- Email/name/phone **normalization**
- **CSV/XLSX import** (streamed, queued in ~500-row chunks); cancel; stuck-import messaging
- Plan contact limits and suppressions enforced on import, API, and purchase ingest
- **Tags** and bulk tag/status/move/delete
- **Behavioral segments** (up to 10 conditions, match all/any):
  - subscribed recently
  - has tags
  - received a campaign
  - opened/clicked (or did not)
  - engagement window (opened/clicked in last N days, or never)
  - live preview count
- **Contact divide** — split a list between workspaces
- Unsubscribe links on every send (campaign, newsletter run, test, contact-level)
- Per-contact **best send hour** used by send-time optimization

---

## Email editor and templates

- Drag-and-drop **Easy Email + MJML** editor
- Desktop and mobile preview
- Merge tags (e.g. `{{first_name}}`)
- HTML import
- Image assets library
- Workspace templates; move between workspaces
- **Pro template gallery** — curated designs; admin can publish or retire
- Design themes and content fingerprinting (same design can be merged in reports)

---

## Campaigns

- Compose, preview, duplicate, schedule, send, relaunch
- Audience: all contacts, tags, a segment, rule-based audience, or a specific email list
- Audience count before send
- **A/B tests**: subject line or send time, with split percent and report comparison
- **Send-time optimization (STO)** — deliver in a window based on when each contact usually opens
- Chunked blasts via Horizon (`SendBlast` → `SendBlastChunk`)
- Statuses: draft, scheduled, sending, sent, failed — with `failure_reason` (never silently returns to draft)
- Live sending progress (`sent + failed / total`); stuck-send detection
- Bulk delete; non-openers count for follow-up
- Domain gate: Send stays disabled until the sending domain is verified

---

## Newsletters

- Recurring weekly or monthly cadence, timezone-aware
- Visual content or **RSS-to-email** (field mapping, max items, skip unchanged feeds)
- Pause / resume / send now
- Per-run reports
- Audience by tags or segment

---

## Test emails

- QA sends (max **10 recipients**) that do not count as full campaigns
- Same editor and engagement reports as campaigns
- Excluded from the main Reports list

---

## Reports and analytics

- Delivery, opens, clicks, unsubscribes, bounces, complaints
- Engagement funnel and per-link click stats
- Lists of engagers; failed/bounced recipients with reason and CSV export
- PDF export; merge reports for campaigns that share the same design
- **Workspace assistant** — natural-language Q&A over campaigns/reports/billing (Gemini or heuristic); export downloads
- Async notices for import done/fail, blast failed/partial, workflow cancelled for plan limit

---

## Capture, landing pages, and automations

### Inbound contacts

- Embeddable website form (field mapping, rate limits, GDPR consent checkbox)
- Public API (`POST /contacts`) with workspace API keys
- Zapier / Make / n8n / Shopify / WooCommerce via keys and webhooks
- Purchase events for ecommerce-style attribution
- Rate-limit stats and recent blocked submissions

### Landing pages

- Block-based editor with starters, styles, SEO, thank-you, form settings
- Publish / unpublish
- Hosted at `{subdomain}.pages.swiftcampaign.net/{slug}`
- Optional **custom domain** + Certbot SSL

### Form drips

- Multi-step welcome/follow-up emails after form or Zapier signup
- Delay in days, template, subject; skip suppressed contacts

### Behavior workflows

- Triggers: tag added, campaign open/click, form submission
- Steps: delay, condition (segment rules), action
- Actions: send email, add tag, remove tag
- Draft / active / paused; enrollment activity (current step, status, last error)
- Workflow sends are metered against the email quota

---

## Billing and usage

- Stripe Checkout, Customer Portal, invoices, monthly or annual
- **Plan & usage** hub: contacts, emails, workspaces used vs limit; what happens at the cap
- Optional **PAYG overage** on paid plans, with spend cap
- Cancel at period end, reactivate, cancel a scheduled plan change
- Refund policy: full refund within 24 hours of first paid subscription
- Usage meters campaign, newsletter, workflow, and form-drip sends
- Trialing and Stripe `past_due` grace keep paid plan limits

---

## Privacy and GDPR

- Consent text and privacy-policy URL on forms
- Per-workspace privacy policy versions
- Retention policies
- Data-subject access and deletion requests (email-verified DSARs)
- Deny requests; audit log
- Compliance checklist
- Public unsubscribe; bounce/complaint suppressions

---

## Sales / referrals

- Sales-people role with a dedicated dashboard
- Referral codes and commission attribution
- Admin: assign customers, mark commissions paid/void

---

## Super-admin platform (`/admin`)

Promote with `php artisan admin:promote your@email.com`.

**Operations:** workspaces, platform users (edit, password, promote/demote, delete), contact transfer between workspaces, deliverability (bounce breakdown, suppress, soft-bounce settings), email usage, resubscribe activity, SES simulator contacts

**Monitoring:** queue stats, retry failed jobs, Laravel Horizon, Laravel Pulse, live presence

**Contact:** public contact-form messages, enterprise HTML proposal editor

**Billing:** plans (create/edit/sync to Stripe), subscriptions, invoices, PAYG overage prices, AWS cost view, finance summary

**Sales:** sales people and commissions

**Marketing:** global and per-page SEO, OG images

---

## Architecture

| Layer | Stack |
|---|---|
| Frontend | React 18 SPA (Create React App), React Router 7 |
| Backend | Laravel 13 API, PHP 8.3, Sanctum |
| Database | MySQL (plus a separate demo DB) |
| Queues | Redis + Horizon (`default` for imports/webhooks/workflows, `mail` for blasts) |
| Mail | AWS SES + SNS bounce/complaint/delivery |
| Payments | Stripe |
| Auth | Email/password + Google OAuth; workspace API keys |

Hosted landing pages are **server-rendered by Laravel**, not the SPA. Queue workers must run or imports, blasts, workflows, and webhooks stall.

Repo layout: `backend/` (Laravel API) · `frontend/` (React SPA).

---

## Out of scope

No CRM/deals, SMS, seat-based billing, or a Mailchimp-sized template marketplace. Caps are contacts, emails per month, and workspaces.
