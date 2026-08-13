# SwiftCampaign — Better App Plan

Context for Cursor: make the **existing** product trustworthy and easier to succeed with.
Not Mailchimp parity. Core editor/reports/Email Setup are already strong — fix silent failures,
honest limits, first-send path, then observability and billing clarity.

Backend: `backend/app/Http/Controllers`, `backend/app/Jobs`, `backend/app/Services`, `backend/app/Support`.
Frontend: `frontend/src/pages`, `frontend/src/components`, `frontend/src/constants/onboardingTours.js`.

Each phase is ordered. Finish a phase before starting the next unless noted parallel-safe.

---

## Phase A — Trust & honesty (P0)

**Status: implemented (2026-08-13).** Ship/migrate `failure_reason` + `failed` status before relying on A3 in production.

Ship these before any new features. They prevent deliverability damage, billing lies, and “it vanished” sends.

### A1. Suppression + contact limits on import / API / purchases
**Why:** UI enforces limits and reactivation; CSV/Zapier/purchase ingest do not.
**Touch:**
- [`ProcessContactImport.php`](backend/app/Jobs/ProcessContactImport.php)
- [`InboundContactService.php`](backend/app/Services/InboundContactService.php)
- [`PurchaseIngestService.php`](backend/app/Services/PurchaseIngestService.php)
- [`ContactReactivationGuard.php`](backend/app/Support/ContactReactivationGuard.php)
- [`PlanLimits.php`](backend/app/Support/PlanLimits.php) / `ContactController` for the pattern to mirror
**Do:**
- Enforce contact plan limits on import chunks, inbound subscribe, and purchase-created contacts (skip or fail rows with clear error counts; never silently exceed).
- Never set `is_active => true` for emails present in `EmailSuppression` (hard bounce/complaint); reuse `ContactReactivationGuard` rules.
- Add Feature tests for import + inbound paths.
**Done when:** Zapier/import cannot grow past plan or revive suppressed addresses.

### A2. Block suppressed contacts in workflows / form drips
**Why:** Campaigns use suppressions; automations only check `is_active` / unsubscribed.
**Touch:**
- [`ProcessWorkflowStep.php`](backend/app/Jobs/ProcessWorkflowStep.php)
- [`ProcessFormLifecycleStep.php`](backend/app/Jobs/ProcessFormLifecycleStep.php)
**Do:** Skip send + advance/cancel enrollment cleanly when suppressed; log a visible reason on the enrollment/step.
**Done when:** Hard-bounce/complaint addresses never get automation mail.

### A3. Blast terminal statuses (stop silent `draft`)
**Why:** [`SendBlast.php`](backend/app/Jobs/SendBlast.php) reverts to `draft` on many failures with only logs.
**Touch:**
- `SendBlast.php`, `SendBlastChunk.php`, Campaign/Newsletter models + migrations if status enum/check needed
- Frontend [`Campaigns.js`](frontend/src/pages/Campaigns.js), campaign detail/editor status badges
**Do:**
- Add `failed` (and keep `sent` for partial success with `failed_count > 0`).
- On abort (unverified domain, bad from, zero sends, thrown error): set `failed` + store a short `failure_reason` (or equivalent column/JSON).
- Never silently return to `draft` after the user clicked Send.
- UI: show reason; allow edit/retry from failed.
**Done when:** A failed queue never looks like an untouched draft.

### A4. Unstick workflow / lifecycle enrollments
**Why:** SES/from failures `return` while enrollment stays `active` forever.
**Touch:** `ProcessWorkflowStep.php`, `ProcessFormLifecycleStep.php`, enrollment models/UI
**Do:** On non-retryable config errors → mark enrollment/step `failed` or `cancelled` with reason; on retryable → schedule retry with backoff. Surface status in Integrations / Workflows UI (minimal: last error string).
**Done when:** No enrollment sits “active” with no next run forever.

### A5. Meter workflow sends in PlanLimits / PAYG
**Why:** Workflows use `Mail::html` without `EmailSend` / lifecycle send rows; usage under-reports.
**Touch:** `ProcessWorkflowStep.php`, [`PlanLimits.php`](backend/app/Support/PlanLimits.php), PAYG meter sync
**Do:** Record each workflow send the same way campaigns/lifecycle do (or extend counters to include them). Gates and Usage UI must match.
**Done when:** One workflow email increments “emails this month” / PAYG like a campaign send.

### A6. Fix PAYG credit estimate + period alignment
**Why:** `estimateUnusedPrepaidCents` uses undefined `$start`/`$end`; meter period ≠ calendar-month usage.
**Touch:**
- [`PaygMeterService.php`](backend/app/Services/PaygMeterService.php)
- [`SubscriptionController.php`](backend/app/Http/Controllers/SubscriptionController.php)
- `PlanLimits::emailsUsedThisMonth` / `syncMeterFromActualUsage`
**Do:** Fix estimate; make PAYG period and usage counters use one definition (prefer Stripe billing period everywhere PAYG is involved; document it in Usage UI copy).
**Done when:** Enabling PAYG with credit does not 500; Usage and PAYG agree at period edges.

### A7. Align paid plan detection with subscription statuses
**Why:** `PlanLimits::for` only treats `subscription_status === 'active'` as paid; trialing/past_due fall to free caps.
**Touch:** [`PlanLimits.php`](backend/app/Support/PlanLimits.php), `User::ACTIVE_SUBSCRIPTION_STATUSES`
**Do:** Treat `trialing` as paid plan limits. Decide product rule for `past_due` (recommend: keep paid limits for a grace window, then free — document in UI). Add tests.
**Done when:** Trial users get their plan’s contact/email caps, not free-tier 100/500 by surprise.

---

## Phase B — First-hour success

**Status: implemented (2026-08-13).**

Users can reach a real first send without guessing.

### B1. First-send checklist
**Why:** Login → workspaces + skippable tip tours; no shared progress toward first send.
**Touch:** new small API or workspace meta for checklist state; frontend shell (e.g. `Layout.js` / dashboard); deep links to Email Setup, Contacts, Campaigns
**Do:** Persistent checklist: create workspace → verify domain → add/import contacts → send test → first campaign. Server- or account-backed completion (not only `localStorage`). Dismissible after complete.
**Done when:** New account always sees next step until first successful send (or explicit dismiss).

### B2. Domain gate UX next to Send
**Why:** Email Setup is strong; disabled Send is only a `title` tooltip.
**Touch:** [`CampaignEditor.js`](frontend/src/pages/CampaignEditor.js), [`SendingDomainBanner.js`](frontend/src/components/SendingDomainBanner.js) (or equivalent)
**Do:** Inline explanation + link to Email Setup when Send is disabled for unverified domain. Banner on campaigns list if domain pending.
**Done when:** User never wonders why Send is greyed out.

### B3. Import stuck messaging + cancel in UI
**Why:** Cancel API exists; frontend never calls it; no “queue may be down” copy.
**Touch:** [`Contacts.js`](frontend/src/pages/Contacts.js), [`ContactImportController.php`](backend/app/Http/Controllers/ContactImportController.php), `ProcessContactImport.php`
**Do:**
- Wire Cancel button to cancel endpoint; make cancel cooperative (job checks status / stop flag each chunk).
- After N minutes with no progress, show: workers may be down / retry / contact support.
- Fix hardcoded red/green inline styles on background notice while touching this.
**Done when:** User can cancel a hung import and understands stall vs progress.

### B4. Prerequisite-aware empty states
**Why:** Campaigns empty says “create campaign” even with 0 contacts / unverified domain.
**Touch:** `Campaigns.js`, `Contacts.js`, newsletters/test-email empties if similar
**Do:** Branch CTAs: no contacts → Import; domain unverified → Email Setup; ready → New campaign / Send test.
**Done when:** Empty states teach the critical path.

### B5. Retarget onboarding tours to setup order
**Why:** Tours teach nav; email-setup tour only if user opens that page.
**Touch:** [`onboardingTours.js`](frontend/src/constants/onboardingTours.js), `OnboardingHost.js`
**Do:** Prefer checklist (B1) as primary; keep tours as secondary tips. Sequence: workspaces → email setup → contacts → campaigns. Do not auto-prefer sidebar over contacts when contacts tour is the goal.
**Done when:** Tips reinforce checklist order, not compete with it.

---

## Phase C — Observability of what already ships

**Status: implemented (2026-08-13).**

Make sends, failures, and automations debuggable for customers (not only admin).

### C1. Failed / bounced recipients in campaign reports
**Why:** Reports show Failed/Bounced counts; no recipient list or export for those.
**Touch:** [`CampaignReport.js`](frontend/src/pages/CampaignReport.js), report/export API, SES event / send tables
**Do:** Click-through or tab for failed/bounced with email + reason; CSV export; short “what next” copy (suppress/clean/check domain). Reuse admin deliverability ideas sparingly — keep workspace-scoped.
**Done when:** “Failed: 47” opens a list users can act on.

### C2. Sending progress + stuck detection
**Why:** List polls `sending` with no sent/total; hung blasts look healthy.
**Touch:** `Campaigns.js`, blast models (`sent_count` / `total_recipients` already or add), `SendBlastChunk`
**Do:** Show `sent + failed / total` while sending; if no progress for threshold → “Possibly stuck” + link to support/logs guidance; ensure finalize cannot leave permanent `sending` when audience skips empty rows (count skipped as failed or adjust total).
**Done when:** Long sends show progress; stuck sends are recognizable.

### C3. Workflow / drip activity view
**Why:** Builders exist; no “who enrolled / last step / why stopped.”
**Touch:** [`WorkflowsPanel.js`](frontend/src/components/WorkflowsPanel.js) (or pages under Integrations), enrollment APIs
**Do:** Per-workflow: recent enrollments, current step, status, last error. Minimal table is enough for v1.
**Done when:** User can answer “why didn’t this welcome email send?” without admin.

### C4. Workspace list hygiene (bounces / suppressions)
**Why:** Admin has bounce tools; customers only see a deliverability score on Email Setup.
**Touch:** Contacts page (not Email Setup — customers rarely revisit domain setup); suppression/bounce query APIs (scope down from admin)
**Do:** Simple view: recent suppressions, bounce/complaint counts, link to export inactive/suppressed. Advice blurb, not a full MXToolbox clone.
**Done when:** Workspace owner can clean lists without Sophion admin.

### C5. Async outcome notifications (minimal)
**Why:** Almost no user-facing notice for import done/fail, blast abort, workflow cancelled for limits.
**Touch:** mailables and/or in-app notification store; jobs that already know outcomes (A3/A4/B3)
**Do:** v1 email or in-app toast/bell for: import completed/failed, blast failed/partial, workflow enrollment cancelled for plan limit. Reuse PAYG alert pattern if useful.
**Done when:** User learns outcomes without refreshing and guessing.

---

## Phase D — Billing & usage clarity

### D1. One “Plan & usage” story in the UI
**Status: implemented (2026-08-13).** Primary hub is `/usage` (Plan & usage); PlanStrip + `email_quota` share one email period story; Subscription is cancel/lifecycle only; PAYG lives on Plan & usage.

**Why:** `Usage.js`, `Billing.js`, `Subscription.js`, and `PlanStatusBar` split the narrative.
**Touch:** those pages + [`Layout.js`](frontend/src/components/Layout.js) status bar
**Do:** Single primary view: plan name, contacts/emails/workspaces used vs limit, what happens at limit (block vs PAYG), one CTA (upgrade / enable PAYG / manage Stripe). Keep Stripe portal for payment method/invoices. Kill jargon (“local credits,” “soft-capped”) or explain in one sentence.
**Done when:** A creator can answer “can I send 200 more emails?” in under 10 seconds.

### D2. Soft-bounce cool-down (deliverability hygiene)
**Status: implemented (2026-08-13).** Transient SES bounces apply a temporary `soft_bounce` suppression (`expires_at`). Defaults: 2 in 14 days → 7-day cool-down. Super admins configure threshold / window / cool-down days under Admin → Deliverability (platform setting `soft_bounce_cooldown`). Send paths honor active suppressions only; list hygiene documents cool-downs.

**Why:** Only permanent bounces suppress; temporary keep getting mailed.
**Touch:** [`SesWebhookProcessor.php`](backend/app/Services/SesWebhookProcessor.php)
**Do:** After N soft bounces in a window, temporary suppress or skip for M days; document in list hygiene (C4). Conservative thresholds.
**Done when:** Chronic soft-bounce addresses stop burning reputation.

### D3. GDPR: deeper erase + send-time consent (when you claim it)
**Why:** Erase is shallow; consent gates ingest but not campaign audience.
**Touch:** [`GdprService`](backend/app/Services/GdprService.php), `CampaignAudience`, retention jobs
**Do:** Expand delete to related form/submission rows as product requires; stop logging full PII in audit payloads; optionally enforce `hasActiveConsent()` on send when workspace requires GDPR consent. Fix retention so “inactive” isn’t only `updated_at` if that wipes recently emailed contacts.
**Done when:** DSAR delete and consent settings match what the UI promises.

---

## Phase E — Polish / acquisition (after A–D)

Do only after trust and first-send path are solid.

| ID | Item | Notes |
|----|------|--------|
| E1 | Public `/integrations` page | Document Zapier/Make/API; link from marketing nav |
| E2 | Public `/pricing` (crawlable) | Live from plans/`PlanLimits`/Stripe; clarify unsubscribed vs contact count |
| E3 | Homepage positioning | Port README For/Not-for; differentiators (SES, PAYG, permissions) |
| E4 | Fix homepage design gallery “coming soon” fallback | [`DesignShowcase.jsx`](frontend/src) — reliable manifest or better fallback |
| E5 | AI subject/body assist in editor | Reuse `ASSISTANT_DRIVER` / Gemini; nice-to-have |
| E6 | Template gallery tags/filters | In-app only; no library arms race |
| E7 | In-app help widget | Only if humans will answer |
| E8 | OpenAPI for public API | After E1; reduces support load for power users |

**Out of scope for this plan:** CRM/deals, SMS, Mailchimp-sized template marketplace, seat-based billing (product is contacts/emails/workspaces — keep it).

---

## Suggested Cursor session order

Work top-to-bottom. One session ≈ one ID unless noted.

1. **A1** — import/API limits + suppression  
2. **A2** — automation suppression checks  
3. **A3** — blast `failed` status + UI  
4. **A4** — unstick workflows/lifecycle  
5. **A5** — meter workflow sends  
6. **A6** — PAYG estimate + period  
7. **A7** — trialing/past_due plan limits  
8. **B1** — first-send checklist  
9. **B2** — domain gate UX  
10. **B3** — import cancel + stuck copy  
11. **B4** — empty states  
12. **B5** — tour sequencing (can merge with B1)  
13. **C2** — sending progress (pairs well after A3)  
14. **C1** — failed/bounce report lists  
15. **C3** — workflow activity  
16. **C5** — async notifications (depends on A3/A4/B3)  
17. **C4** — workspace list hygiene  
18. **D1** — unified plan & usage UI  
19. **D2** — soft-bounce cool-down  
20. **D3** — GDPR deepen (schedule when compliance owns the rules)  
21. **E1–E8** — marketing/polish as capacity allows  

Parallel-safe: E1/E2/E3 (marketing) can run beside Phase A if a second person owns copy/prices — they do not unblock A–D.

---

## Definition of “better app” for this plan

A user who signs up can:

1. Follow a clear path to a real first send  
2. Trust that UI, import, API, and workflows obey the same limits and suppressions  
3. See why a send failed and who bounced  
4. Understand plan usage without decoding PAYG jargon  
5. Debug a welcome drip without guessing  

When those are true, revisit growth features (AI, more templates, public comparison pages) — not before.
