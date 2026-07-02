# SwiftCampaign Enterprise Proposal

Self-contained HTML proposal document for enterprise sales. Used by the admin panel proposal preview (`GET /api/admin/proposal/preview`) to generate client-specific proposals.

## Opening the proposal

### From the admin panel

1. Log in as a super admin and open **Admin Panel → Proposal**.
2. Fill in client details (company name, date, account executive, custom terms).
3. Click **Preview HTML** for an inline iframe preview, or **Open in new tab** for the full document.

The backend reads `docs/proposal/index.html`, replaces placeholders with your form values, and returns the rendered HTML.

### Directly in a browser

Open the file locally:

```bash
xdg-open docs/proposal/index.html
# or
firefox docs/proposal/index.html
```

Placeholders appear in amber italic until replaced via the admin preview API.

## Printing / saving as PDF

The document includes print CSS optimised for **A4** output. The sticky sidebar table of contents is hidden automatically in print.

1. Open the proposal (admin preview or direct file).
2. Use the browser print dialog (`Ctrl+P` / `Cmd+P`).
3. Set destination to **Save as PDF** (or your system PDF printer).
4. Recommended settings:
   - Paper size: **A4**
   - Margins: **Default** (the stylesheet uses 18 mm / 16 mm)
   - Background graphics: **On** (preserves card styling in PDF)

For client-facing PDFs, use the admin panel so placeholders are filled before printing.

## Placeholders

These four strings must appear exactly as shown in `index.html`. The admin API replaces them when values are provided.

| Placeholder | Admin form field | Description |
|-------------|------------------|-------------|
| `[Client Company Name]` | Client company name | Appears on cover, CTA, and meta block |
| `[Proposal Date]` | Proposal date | Cover meta and next-steps footer |
| `[Account Executive Name]` | Account executive | Cover meta and CTA contact line |
| `[Custom Enterprise Terms]` | Custom enterprise terms | Enterprise section (supports multiline) |

Empty fields leave placeholders visible in amber italic styling.

## Document structure

| Section ID | Content |
|------------|---------|
| `cover` | Title page with meta definition list |
| `executive-summary` | Overview and four stat boxes |
| `problem-solution` | Challenge/solution columns and workflow diagram |
| `platform-overview` | Six pillar cards |
| `feature-catalog` | Plan matrix and 14 feature category blocks |
| `enterprise` | Four enterprise pillars and custom terms |
| `architecture` | Tech stack table and integration SVG |
| `pricing` | Plan comparison table |
| `implementation` | Four-week timeline |
| `differentiators` | Six competitive differentiators |
| `next-steps` | CTA box |
| `appendix` | Permissions, API overview, glossary |

## Branding

- **Product:** SwiftCampaign
- **Company:** Sophion Ltd
- **Contact:** info@sophion.co.uk

## File location

```
docs/proposal/index.html   ← template (this directory)
docs/proposal/README.md    ← this file
```

The Laravel controller resolves the template at `dirname(base_path())/docs/proposal/index.html` (sibling of the `backend/` folder).
