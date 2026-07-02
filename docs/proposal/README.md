# SwiftCampaign Enterprise Proposal

A visual, homepage-inspired HTML proposal for pitching SwiftCampaign to enterprise clients. Feature sections include UI mockups matching the live marketing site (reports, campaigns, forms, newsletters) plus real template thumbnails from the design gallery.

## Quick start

1. **Super admin (recommended):** Admin → Operations → **Proposal** — fill client fields and click **Preview HTML**.
2. **Direct:** Open [`index.html`](index.html) in any modern browser.

## Export to PDF

1. Open the preview in Chrome or Edge.
2. Press **Ctrl+P** (or **Cmd+P** on macOS).
3. Destination: **Save as PDF** · Paper: **A4** · Enable **Background graphics**.

## Customize placeholders

| Placeholder | Example |
|-------------|---------|
| `[Client Company Name]` | Acme Corporation |
| `[Proposal Date]` | 2 July 2026 |
| `[Account Executive Name]` | Jane Smith |
| `[Custom Enterprise Terms]` | Rich text in Admin → Proposal (bold, lists, links) |

Find-and-replace in `index.html`, or use the admin Proposal panel (values injected via `GET /api/admin/proposal/preview`).

## Document sections

1. Cover
2. Summary
3. **Reports** — engagement funnel mockup (homepage hero)
4. **Campaigns** — 4-step editor mockup
5. **Forms** — embed + automation flow (homepage forms section)
6. **Newsletters** — recurring schedule mockup (homepage newsletters section)
7. **Designs** — pro template thumbnails (homepage gallery)
8. Enterprise highlights
9. Pricing
10. Next steps

Template images load from the same CDN URLs as the public homepage (`Easy-Email-Pro/email-templates` thumbnails). An internet connection is required for design thumbnails in preview/PDF.
