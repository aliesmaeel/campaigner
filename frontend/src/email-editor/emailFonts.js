/**
 * Fonts offered in the email editor.
 * Web families are self-hosted woff2 files in public/fonts (see scripts/download-email-fonts.mjs).
 */

export const EMAIL_FONTS_STYLESHEET = `${process.env.PUBLIC_URL || ''}/fonts/email-fonts.css`;

/** Matches easy-email's built-in page default so existing designs stay selected. */
export const EMAIL_SYSTEM_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans','Helvetica Neue', sans-serif";

export const EMAIL_SYSTEM_FONTS = [
  { label: 'System default', value: EMAIL_SYSTEM_FONT_STACK },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, Times, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
];

export const EMAIL_WEB_FONTS = [
  { label: 'Inter', name: 'Inter', file: 'inter', value: "'Inter', Arial, sans-serif" },
  { label: 'Roboto', name: 'Roboto', file: 'roboto', value: "'Roboto', Arial, sans-serif" },
  { label: 'Open Sans', name: 'Open Sans', file: 'open-sans', value: "'Open Sans', Arial, sans-serif" },
  { label: 'Lato', name: 'Lato', file: 'lato', value: "'Lato', Arial, sans-serif" },
  { label: 'Montserrat', name: 'Montserrat', file: 'montserrat', value: "'Montserrat', Arial, sans-serif" },
  { label: 'Poppins', name: 'Poppins', file: 'poppins', value: "'Poppins', Arial, sans-serif" },
  { label: 'Nunito', name: 'Nunito', file: 'nunito', value: "'Nunito', Arial, sans-serif" },
  { label: 'Merriweather', name: 'Merriweather', file: 'merriweather', value: "'Merriweather', Georgia, serif" },
  { label: 'Playfair Display', name: 'Playfair Display', file: 'playfair-display', value: "'Playfair Display', Georgia, serif" },
  { label: 'Source Sans 3', name: 'Source Sans 3', file: 'source-sans-3', value: "'Source Sans 3', Arial, sans-serif" },
].map((font) => ({
  ...font,
  href: `/fonts/${font.file}.css`,
}));

export const EMAIL_FONT_LIST = [
  ...EMAIL_SYSTEM_FONTS,
  ...EMAIL_WEB_FONTS.map(({ label, value }) => ({ label, value })),
];

const WEB_FONTS_BY_NAME = new Map(
  EMAIL_WEB_FONTS.map((font) => [font.name.toLowerCase(), font]),
);

export function primaryFontFamily(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';

  let token = '';
  let quote = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = '';
      else token += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ',') break;
    token += ch;
  }
  return token.trim().toLowerCase();
}

function collectUsedFontNames(content) {
  const names = new Set();

  const addDeclaration = (value) => {
    if (typeof value !== 'string' || !value) return;
    const familyRe = /font-family\s*:\s*([^;}{]+)/gi;
    let match = familyRe.exec(value);
    while (match) {
      const name = primaryFontFamily(match[1]);
      if (name) names.add(name);
      match = familyRe.exec(value);
    }
    const faceRe = /\bface\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    match = faceRe.exec(value);
    while (match) {
      const name = primaryFontFamily(match[1] || match[2] || '');
      if (name) names.add(name);
      match = faceRe.exec(value);
    }
  };

  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    Object.entries(node).forEach(([key, value]) => {
      if (key === 'font-family' && typeof value === 'string') {
        const name = primaryFontFamily(value);
        if (name) names.add(name);
        return;
      }
      if (typeof value === 'string') {
        if (/font-family\s*:|\bface\s*=/i.test(value)) addDeclaration(value);
        return;
      }
      if (value && typeof value === 'object') visit(value);
    });
  };

  visit(content);
  return names;
}

function sameFonts(current, next) {
  if (current.length !== next.length) return false;
  return current.every((font, index) => (
    font?.name === next[index]?.name && font?.href === next[index]?.href
  ));
}

/** Keep page.fonts in sync with the families actually used, so MJML emits font links. */
export function syncEmailFonts(content) {
  if (!content || content.type !== 'page') return { content, changed: false };

  const used = collectUsedFontNames(content);
  const needed = EMAIL_WEB_FONTS
    .filter((font) => used.has(font.name.toLowerCase()))
    .map((font) => ({ name: font.name, href: font.href }));

  const catalogNames = new Set(EMAIL_WEB_FONTS.map((font) => font.name));
  const current = Array.isArray(content.data?.value?.fonts)
    ? content.data.value.fonts.filter(Boolean)
    : [];
  const kept = current.filter((font) => font?.name && !catalogNames.has(font.name));
  const nextFonts = [...needed, ...kept];

  if (sameFonts(current, nextFonts)) return { content, changed: false };

  const next = JSON.parse(JSON.stringify(content));
  next.data = next.data || {};
  next.data.value = { ...(next.data.value || {}), fonts: nextFonts };
  return { content: next, changed: true };
}

export function absolutizeEmailFontUrls(html, origin) {
  const base = String(origin || '').replace(/\/$/, '');
  if (!html || !base) return html;
  return html.replace(
    /((?:href\s*=\s*["']|url\(\s*["']?))\/fonts\//gi,
    `$1${base}/fonts/`,
  );
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/** Link + @font-face tags for the families a saved email actually uses. */
export function emailFontHeadMarkup(fonts, origin) {
  const base = String(origin || '').replace(/\/$/, '');
  if (!base) return '';

  const links = [];
  const faces = [];

  (fonts || []).filter(Boolean).forEach((font) => {
    const web = WEB_FONTS_BY_NAME.get(String(font.name || '').toLowerCase());
    if (!web) {
      if (!font.href) return;
      const href = font.href.startsWith('/fonts/') ? `${base}${font.href}` : font.href;
      links.push(`<link rel="stylesheet" href="${escapeAttr(href)}" type="text/css">`);
      return;
    }

    links.push(`<link rel="stylesheet" href="${base}${web.href}" type="text/css">`);
    [400, 700].forEach((weight) => {
      faces.push(
        `@font-face{font-family:'${web.name}';font-style:normal;font-weight:${weight};src:url('${base}/fonts/${web.file}-latin-${weight}.woff2') format('woff2');}`,
      );
    });
  });

  const style = faces.length ? `<style type="text/css">${faces.join('')}</style>` : '';
  return `${links.join('')}${style}`;
}
