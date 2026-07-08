import {
  htmlTableEmailToMjml,
  isTableBasedEmail,
  parseEmailDocument,
} from './htmlTableEmailToMjml';
import { importHtmlToEasyEmail } from './importHtml';
import { ensureWrapperHierarchy } from './importPostProcess';

const MINIMAL_TABLE_EMAIL = `<!DOCTYPE html>
<html>
<head><title>Test Newsletter</title></head>
<body style="margin:0;background:#f4f4f4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center">
  <table class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;background:#ffffff;">
    <tr><td align="center" style="padding:20px;">
      <img src="https://example.com/logo.png" alt="Logo" width="150" />
    </td></tr>
    <tr><td style="padding:20px;">
      <h1 style="margin:0;">Welcome</h1>
      <p>Hello world</p>
    </td></tr>
    <tr><td align="center" style="padding:20px;">
      <a href="https://example.com" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;">Click me</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

const MULTI_COLUMN_EMAIL = `<!DOCTYPE html>
<html>
<body style="margin:0;">
<table width="100%"><tr><td align="center">
  <table class="email-container" width="600" style="width:600px;">
    <tr>
      <td width="33%" style="padding:10px;"><img src="https://example.com/a.png" alt="A" width="100" /></td>
      <td width="33%" style="padding:10px;"><p>Column B</p></td>
      <td width="33%" style="padding:10px;"><p>Column C</p></td>
    </tr>
  </table>
</td></tr></table>
</body>
</html>`;

const SIMPLE_DIV_EMAIL = `<h1>Hello</h1><p>Not a table email</p>`;

const TRIMMED_ALARAB_EMAIL = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<title>مجلة العرب</title>
<style>.hd{font-weight:bold}</style>
</head>
<body style="background:#0b0b0d;">
<div style="display:none;max-height:0;overflow:hidden;">Preheader text here</div>
<table role="presentation" width="100%"><tr><td align="center">
  <table class="container" width="600" style="width:600px;background:#0e0e10;">
    <!-- HEADER -->
    <tr><td align="center" style="padding:20px;">
      <img src="https://example.com/logo.png" alt="Logo" width="120" />
    </td></tr>
    <!-- COVER -->
    <tr><td align="center" style="padding:10px;">
      <img src="https://example.com/cover.jpg" alt="Cover" width="500" />
      <div class="hd" style="color:#fff;font-size:24px;">Headline</div>
    </td></tr>
    <!-- CTA -->
    <tr><td align="center" style="padding:20px;">
      <table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>
        <td style="background:#D9BE86;">
          <a href="https://example.com" style="display:inline-block;padding:15px 44px;color:#0e0e10;">اقرأ العدد</a>
        </td>
      </tr></table>
    </td></tr>
    <!-- IN THIS ISSUE -->
    <tr><td style="padding:20px;">
      <table role="presentation" width="100%"><tr>
        <td width="50%"><div class="hd">Topic A</div></td>
        <td width="50%"><div class="hd">Topic B</div></td>
      </tr></table>
    </td></tr>
  </table>
</td></tr></table>
</body>
</html>`;

describe('htmlTableEmailToMjml', () => {
  test('detects table-based emails', () => {
    expect(isTableBasedEmail(parseEmailDocument(MINIMAL_TABLE_EMAIL))).toBe(true);
    expect(isTableBasedEmail(parseEmailDocument(MULTI_COLUMN_EMAIL))).toBe(true);
    expect(isTableBasedEmail(parseEmailDocument(TRIMMED_ALARAB_EMAIL))).toBe(true);
    expect(isTableBasedEmail(parseEmailDocument(SIMPLE_DIV_EMAIL))).toBe(false);
  });

  test('converts minimal table email to section/column/components', () => {
    const { mjml } = htmlTableEmailToMjml(MINIMAL_TABLE_EMAIL);

    expect(mjml).toContain('<mj-section');
    expect(mjml).toContain('<mj-column');
    expect(mjml).toContain('<mj-image');
    expect(mjml).toContain('<mj-text');
    expect(mjml).toContain('<mj-button');
    expect(mjml).not.toContain('<mj-table');
  });

  test('converts multi-column row into multiple mj-columns', () => {
    const { mjml } = htmlTableEmailToMjml(MULTI_COLUMN_EMAIL);

    const columnCount = (mjml.match(/<mj-column/g) || []).length;
    expect(columnCount).toBeGreaterThanOrEqual(3);
    expect(mjml).not.toContain('<mj-table');
  });

  test('extracts metadata from trimmed alarab fixture', () => {
    const { mjml, metadata } = htmlTableEmailToMjml(TRIMMED_ALARAB_EMAIL);

    expect(metadata.title).toContain('مجلة العرب');
    expect(metadata.preheader).toContain('Preheader text here');
    expect(metadata.direction).toBe('rtl');
    expect(mjml).toContain('<mj-image');
    expect(mjml).toContain('<mj-button');
    expect(mjml).not.toContain('<mj-table');
  });
});

describe('importHtmlToEasyEmail', () => {
  test('produces wrapper → section → column hierarchy for table emails', () => {
    const template = importHtmlToEasyEmail(MINIMAL_TABLE_EMAIL);

    expect(template.subject).toBe('Test Newsletter');
    expect(template.content.type).toBe('page');
    expect(template.content.children[0].type).toBe('wrapper');

    const wrapper = template.content.children[0];
    const sections = wrapper.children.filter((c) => c.type === 'section');
    expect(sections.length).toBeGreaterThanOrEqual(3);

    const firstSection = sections[0];
    expect(firstSection.children[0].type).toBe('column');
    expect(firstSection.children[0].children[0].type).toBe('image');
  });

  test('imports trimmed alarab email into editable blocks', () => {
    const template = importHtmlToEasyEmail(TRIMMED_ALARAB_EMAIL);

    expect(template.subTitle).toContain('Preheader text here');
    expect(template.content.children[0].type).toBe('wrapper');

    const wrapper = template.content.children[0];
    const sections = wrapper.children.filter((c) => c.type === 'section');
    expect(sections.length).toBeGreaterThanOrEqual(4);

    const componentTypes = sections.flatMap((section) =>
      section.children.flatMap((col) => col.children.map((c) => c.type)),
    );
    expect(componentTypes).toContain('image');
    expect(componentTypes).toContain('text');
    expect(componentTypes).toContain('button');
    expect(componentTypes).not.toContain('table');
  });

  test('falls back to simple HTML converter for non-table content', () => {
    const template = importHtmlToEasyEmail(SIMPLE_DIV_EMAIL);

    expect(template.content.type).toBe('page');
    expect(template.content.children[0].type).toBe('wrapper');
    const sections = template.content.children[0].children.filter((c) => c.type === 'section');
    expect(sections.length).toBeGreaterThan(0);
  });
});

describe('ensureWrapperHierarchy', () => {
  test('wraps loose sections under a wrapper block', () => {
    const page = {
      type: 'page',
      children: [{ type: 'section', children: [] }],
    };
    const result = ensureWrapperHierarchy(page);
    expect(result.children).toHaveLength(1);
    expect(result.children[0].type).toBe('wrapper');
    expect(result.children[0].children[0].type).toBe('section');
  });
});
