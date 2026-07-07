/**
 * Convert docs/final.html into easy-email pro template JSON (template44).
 *
 * Run from repo root: node frontend/scripts/convert-final-html.mjs
 */
import { JSDOM } from 'jsdom';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
const HTML_PATH = join(ROOT, 'docs/final.html');
const OUT_JSON = join(__dirname, '../public/email-templates/data/template44.json');
const OUT_THUMB = join(__dirname, '../public/email-templates/thumbnails/template44.png');

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
for (const k of ['window', 'document', 'DOMParser', 'Node', 'Element', 'HTMLElement', 'Image']) {
  global[k] = dom.window[k];
}

const { MjmlToJson } = await import('easy-email-extensions');

function sanitizeMjml(mjml) {
  return mjml.replace(/&(?!(#\d+|#x[\da-fA-F]+|[a-zA-Z]+;))/g, '&amp;');
}

/** MjmlToJson rejects literal &nbsp; and unclosed <br> inside mj-text HTML. */
function sanitizeTextHtml(html) {
  return html
    .replace(/&nbsp;/g, '\u00A0')
    .replace(/<br>/gi, '<br/>');
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');
}

function extractImages(html) {
  const re = /<img([^>]+)>/g;
  const images = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1];
    const src = attrs.match(/src="(data:image\/[^"]+)"/)?.[1] || '';
    const alt = attrs.match(/alt="([^"]*)"/)?.[1] || '';
    const width = attrs.match(/width="(\d+)"/)?.[1] || 'auto';
    if (src.startsWith('data:image/')) {
      images.push({ src, alt, width });
    }
  }
  return images;
}

function getSectionMap(html) {
  const containerMatch = html.match(/class="email-container"[^>]*>([\s\S]*)<\/table>\s*<\/td>\s*<\/tr>\s*<\/table>/);
  if (!containerMatch) throw new Error('Could not find email-container in final.html');
  const parts = containerMatch[1].split(/<!--\s*([^>]+?)\s*-->/);
  const sections = {};
  for (let i = 1; i < parts.length; i += 2) {
    sections[parts[i].trim()] = parts[i + 1] || '';
  }
  return sections;
}

function extractTitle(html) {
  return html.match(/<title>([^<]+)<\/title>/)?.[1]?.trim() || 'Raw District II Dubai';
}

function extractPreheader(html) {
  const m = html.match(/<div style="display:none[^>]*>([\s\S]*?)<\/div>/);
  if (!m) return '';
  return m[1].replace(/&nbsp;|&zwnj;|\s+/g, ' ').trim();
}

function extractStyleBlock(html) {
  const m = html.match(/<style>([\s\S]*?)<\/style>/);
  return m ? m[1].trim() : '';
}

function mjImage(img, extra = '') {
  const widthAttr = /width=/.test(extra) ? '' : `width="${img.width}px"`;
  const parts = [`src="${escapeAttr(img.src)}"`, `alt="${escapeAttr(img.alt)}"`];
  if (widthAttr) parts.push(widthAttr);
  if (extra) parts.push(extra);
  return `<mj-image ${parts.join(' ')}/>`;
}

function mjText(html, attrs = '') {
  const attrStr = attrs ? ` ${attrs}` : '';
  return `<mj-text${attrStr}>${sanitizeTextHtml(html)}</mj-text>`;
}

function section(children, attrs = '') {
  const attrStr = attrs ? ` ${attrs}` : '';
  return `<mj-section${attrStr}>${children}</mj-section>`;
}

function column(children, attrs = '') {
  const attrStr = attrs ? ` ${attrs}` : '';
  return `<mj-column${attrStr}>${children}</mj-column>`;
}

function section1(children, sectionAttrs = 'padding="0"', colAttrs = '') {
  return section(column(children, colAttrs), sectionAttrs);
}

function section2(left, right, sectionAttrs = 'padding="0"') {
  return section(
    `${column(left, 'width="50%" padding="0"')}${column(right, 'width="50%" padding="0"')}`,
    sectionAttrs,
  );
}

function section3(c1, c2, c3, sectionAttrs = 'padding="0"') {
  return section(
    `${column(c1, 'width="33.33%" padding="0"')}${column(c2, 'width="33.33%" padding="0"')}${column(c3, 'width="33.33%" padding="0"')}`,
    sectionAttrs,
  );
}

function buildMjml(html, images) {
  const sections = getSectionMap(html);
  const title = extractTitle(html);
  const preheader = extractPreheader(html);
  const css = extractStyleBlock(html);

  const [
    logoHeader,
    hero,
    locImg1,
    locImg2,
    amenity1,
    amenity2,
    amenity3,
    masterplan,
    logoFooter,
  ] = images;

  const connectivityTable = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family: Arial, Helvetica, sans-serif; font-size:13px; color:#2a2a2a;">
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Metro Station</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">A park away</td></tr>
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Palm Jebel Ali / Expo City</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">10 min</td></tr>
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Dubai Marina</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">15 min</td></tr>
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Palm Jumeirah</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">20 min</td></tr>
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Al Maktoum Int'l Airport</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">25 min</td></tr>
  <tr><td style="padding:6px 4px; border-bottom:1px solid #eee;">Dubai Int'l Airport</td><td align="right" style="padding:6px 4px; border-bottom:1px solid #eee; font-weight:bold;">30 min</td></tr>
  <tr><td style="padding:6px 4px;">Abu Dhabi</td><td align="right" style="padding:6px 4px; font-weight:bold;">50 min</td></tr>
</table>`;

  const priceTable = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-family: Arial, Helvetica, sans-serif;">
  <tr><td style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#ffffff; font-size:15px;">Studio <span style="color:#8c8c8c; font-size:12px;">· from 380 sq.ft.</span></td><td align="right" style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#c9a666; font-size:17px; font-weight:bold;">AED 666K</td></tr>
  <tr><td style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#ffffff; font-size:15px;">1&nbsp;Bedroom <span style="color:#8c8c8c; font-size:12px;">· from 620 sq.ft.</span></td><td align="right" style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#c9a666; font-size:17px; font-weight:bold;">AED 949K</td></tr>
  <tr><td style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#ffffff; font-size:15px;">2&nbsp;Bedroom <span style="color:#8c8c8c; font-size:12px;">· from 1,054 sq.ft.</span></td><td align="right" style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#c9a666; font-size:17px; font-weight:bold;">AED 1.6M</td></tr>
  <tr><td style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#ffffff; font-size:15px;">3&nbsp;Bedroom <span style="color:#8c8c8c; font-size:12px;">· from 1,400 sq.ft.</span></td><td align="right" style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#c9a666; font-size:17px; font-weight:bold;">AED 1.9M</td></tr>
  <tr><td style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#ffffff; font-size:15px;">Office Space <span style="color:#8c8c8c; font-size:12px;">· from 700 sq.ft.</span></td><td align="right" style="padding:16px 10px; border-bottom:1px solid #2e2e2e; color:#c9a666; font-size:17px; font-weight:bold;">AED 1.4M</td></tr>
  <tr><td style="padding:16px 10px; color:#ffffff; font-size:15px;">Retail Space <span style="color:#8c8c8c; font-size:12px;">· from 1,000 sq.ft.</span></td><td align="right" style="padding:16px 10px; color:#c9a666; font-size:17px; font-weight:bold;">AED 2.9M</td></tr>
</table>`;

  const planCard50 = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3ddd0;">
  <tr><td align="center" style="background-color:#faf8f4; padding:18px 16px;">
    <div style="font-family: 'Playfair Display', Georgia, serif; font-size:28px; color:#141414; font-weight:bold;">50<span style="font-size:16px;">/</span>50</div>
    <div style="font-family: Arial, Helvetica, sans-serif; font-size:11px; letter-spacing:1.5px; text-transform:uppercase; color:#8c7a56; margin-top:4px;">During Construction / On Completion</div>
  </td></tr>
  <tr><td style="padding:16px 18px 20px 18px; font-family: Arial, Helvetica, sans-serif; font-size:13px; color:#2a2a2a; line-height:22px;">
    20% on booking (+4% DLD + admin), 5 instalments of 5% through construction, 50% on completion, Q2 2029.
  </td></tr>
</table>`;

  const planCard60 = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3ddd0;">
  <tr><td align="center" style="background-color:#faf8f4; padding:18px 16px;">
    <div style="font-family: 'Playfair Display', Georgia, serif; font-size:28px; color:#141414; font-weight:bold;">60<span style="font-size:16px;">/</span>40</div>
    <div style="font-family: Arial, Helvetica, sans-serif; font-size:11px; letter-spacing:1.5px; text-transform:uppercase; color:#8c7a56; margin-top:4px;">Post-Handover Option</div>
  </td></tr>
  <tr><td style="padding:16px 18px 20px 18px; font-family: Arial, Helvetica, sans-serif; font-size:13px; color:#2a2a2a; line-height:22px;">
    20% on booking (+4% DLD + admin), staged instalments to 60% on completion, remaining 40% spread quarterly over 3 years post-handover.
  </td></tr>
</table>`;

  const bodySections = [
    section1(mjImage(logoHeader, 'align="center" padding="28px 24px 22px 24px"'), 'background-color="#ffffff" padding="0"'),

    section1(mjImage(hero, 'fluid-on-mobile="true"'), 'padding="0"'),

    section1([
      mjText('<div style="font-family: \'Playfair Display\', Georgia, serif; color:#ffffff; font-size:13px; letter-spacing:3px; text-transform:uppercase; margin-bottom:10px; text-align:center;">Imtiaz Developments Presents</div>', 'padding="0 24px 10px 24px" align="center"'),
      mjText('<div style="font-family: \'Playfair Display\', Georgia, serif; color:#ffffff; font-size:34px; line-height:38px; font-weight:700; letter-spacing:1px; text-align:center;">RAW DISTRICT II&nbsp;DUBAI</div>', 'css-class="h1" padding="0 24px 8px 24px" align="center"'),
      mjText('<div style="font-family: \'Playfair Display\', Georgia, serif; color:#c9a666; font-size:15px; letter-spacing:2px; text-align:center;">SHEIKH ZAYED ROAD &nbsp;•&nbsp; LIFE IN DISPLAY, CONTINUED</div>', 'padding="0 24px 24px 24px" align="center"'),
    ].join(''), 'background-color="#141414" padding="26px 0 24px 0"'),

    section1([
      mjText('<p style="margin:0 0 16px 0; font-size:16px; line-height:26px; font-family: Georgia, \'Times New Roman\', serif; color:#2a2a2a;">A short walk from the original Raw District, fronted by its own park, a second address rises on Sheikh Zayed Road, same beliefs, same finishes, same name. One gave the district somewhere to live. This one gives it somewhere to build.</p>', 'padding="34px 44px 0 44px"'),
      mjText('<p style="margin:0; font-size:16px; line-height:26px; font-family: Georgia, \'Times New Roman\', serif; color:#2a2a2a;"><strong>Two addresses. One ecosystem.</strong> Offices, co-working, retail and fully furnished residences, all sharing one park, one ground, and a district that finally completes itself.</p>', 'padding="0 44px 10px 44px"'),
    ].join(''), 'background-color="#ffffff" padding="0"'),

    section1(mjText('<div style="border-top:1px solid #e3ddd0;"></div>', 'padding="22px 44px 0 44px"'), 'background-color="#ffffff" padding="0"'),

    section1([
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; color:#141414; font-size:12px; letter-spacing:3px; text-transform:uppercase; text-align:center;">Location &amp; Connectivity</div>', 'padding="30px 44px 6px 44px" align="center"'),
      mjText('<div class="h2" style="font-family: \'Playfair Display\', Georgia, serif; color:#141414; font-size:26px; line-height:32px; margin-top:6px; text-align:center;">A Park Away From Everywhere</div>', 'padding="0 44px 14px 44px" align="center"'),
      mjText('<p style="margin:0; font-family: Georgia, \'Times New Roman\', serif; color:#2a2a2a; font-size:15px; line-height:24px; text-align:center;">80,000 sq. ft. of flame trees set the front of the district alight every summer, with the metro on the far side. Getting there isn\'t a commute. It\'s an experience.</p>', 'padding="0 44px 0 44px" align="center"'),
    ].join(''), 'background-color="#ffffff" padding="0"'),

    section2(
      mjImage(locImg1, 'padding="0 8px 16px 0"'),
      mjImage(locImg2, 'padding="0 0 16px 8px"'),
      'padding="24px 24px 0 24px" background-color="#ffffff"',
    ),

    section1(mjText(connectivityTable, 'padding="8px 44px 30px 44px"'), 'background-color="#ffffff" padding="0"'),

    section1([
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; color:#c9a666; font-size:12px; letter-spacing:3px; text-transform:uppercase; text-align:center;">Make It Yours</div>', 'padding="0 44px 6px 44px" align="center"'),
      mjText('<div class="h2" style="font-family: \'Playfair Display\', Georgia, serif; color:#ffffff; font-size:26px; line-height:32px; margin-top:6px; text-align:center;">Unit Types &amp; Starting Prices</div>', 'padding="0 44px 22px 44px" align="center"'),
      mjText(priceTable, 'padding="0 34px"'),
    ].join(''), 'background-color="#141414" padding="38px 0 34px 0"'),

    section1([
      mjText('<span style="font-family: Arial, Helvetica, sans-serif; color:#141414; font-size:13px; letter-spacing:2px; text-transform:uppercase;">Handover</span> <span style="font-family: \'Playfair Display\', Georgia, serif; color:#141414; font-size:20px; font-weight:bold; margin-left:10px;">Q2 2029</span>', 'align="center" padding="20px 24px"'),
    ].join(''), 'background-color="#c9a666" padding="0"'),

    section1([
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; color:#141414; font-size:12px; letter-spacing:3px; text-transform:uppercase; text-align:center;">Flexible Terms</div>', 'padding="36px 44px 6px 44px" align="center"'),
      mjText('<div class="h2" style="font-family: \'Playfair Display\', Georgia, serif; color:#141414; font-size:26px; line-height:32px; margin-top:6px; text-align:center;">Payment Plan</div>', 'padding="0 44px 8px 44px" align="center"'),
    ].join(''), 'background-color="#ffffff" padding="0"'),

    section2(
      mjText(planCard50, 'padding="0 8px 16px 0"'),
      mjText(planCard60, 'padding="0 0 16px 8px"'),
      'padding="20px 24px 6px 24px" background-color="#ffffff"',
    ),

    section1(mjText('<p style="margin:0; font-family: Arial, Helvetica, sans-serif; font-size:12px; color:#8c8c8c; text-align:center; line-height:18px;">*Instalment dates run from Nov 2026 through Oct 2028. Full schedule shared on request.</p>', 'padding="6px 44px 30px 44px"'), 'background-color="#ffffff" padding="0"'),

    section1(mjText('<div style="border-top:1px solid #e3ddd0;"></div>', 'padding="0 44px"'), 'background-color="#ffffff" padding="0"'),

    section1([
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; color:#141414; font-size:12px; letter-spacing:3px; text-transform:uppercase; text-align:center;">Work Meets Play</div>', 'padding="34px 44px 6px 44px" align="center"'),
      mjText('<div class="h2" style="font-family: \'Playfair Display\', Georgia, serif; color:#141414; font-size:26px; line-height:32px; margin-top:6px; text-align:center;">Built To Bond</div>', 'padding="0 44px 14px 44px" align="center"'),
      mjText('<p style="margin:0; font-family: Georgia, \'Times New Roman\', serif; color:#2a2a2a; font-size:15px; line-height:24px; text-align:center;">The Design Lab, The Studio, The Forum, The Stage, The Shuffle, Raw Theory outdoor gym, Distrikt Table, zero-gravity nap pods, cinema, pools and more, a system built to keep things moving.</p>', 'padding="0 44px 0 44px" align="center"'),
    ].join(''), 'background-color="#ffffff" padding="0"'),

    section3(
      [
        mjImage(amenity1, 'padding="0 6px 6px 0" align="center"'),
        mjText('<div style="font-family: Arial, Helvetica, sans-serif; font-size:11px; color:#8c8c8c; text-align:center; margin-top:6px; letter-spacing:0.5px;">RAW THEORY, OUTDOOR GYM</div>', 'padding="0 6px 14px 0" align="center"'),
      ].join(''),
      [
        mjImage(amenity2, 'padding="0 6px 6px 6px" align="center"'),
        mjText('<div style="font-family: Arial, Helvetica, sans-serif; font-size:11px; color:#8c8c8c; text-align:center; margin-top:6px; letter-spacing:0.5px;">THE CLUBHOUSE</div>', 'padding="0 6px 14px 6px" align="center"'),
      ].join(''),
      [
        mjImage(amenity3, 'padding="0 0 6px 6px" align="center"'),
        mjText('<div style="font-family: Arial, Helvetica, sans-serif; font-size:11px; color:#8c8c8c; text-align:center; margin-top:6px; letter-spacing:0.5px;">A PLACE TO LAND</div>', 'padding="0 0 14px 6px" align="center"'),
      ].join(''),
      'padding="22px 24px 0 24px" background-color="#ffffff"',
    ),

    section1(mjImage(masterplan, 'fluid-on-mobile="true"'), 'padding="34px 0 0 0" background-color="#ffffff"'),

    section1([
      mjText('<div class="h2" style="font-family: \'Playfair Display\', Georgia, serif; color:#141414; font-size:22px; line-height:28px; text-align:center;">A World Of Its Own</div>', 'padding="26px 44px 10px 44px" align="center"'),
      mjText('<p style="font-family: Georgia, \'Times New Roman\', serif; color:#2a2a2a; font-size:15px; line-height:24px; margin:0; text-align:center;">Two buildings, one to make in, one to land in, set a short distance apart, sharing one ground and one park. By Imtiaz Developments, AED 10 billion portfolio, 40+ projects, 2,000+ units delivered since 1993.</p>', 'padding="0 44px 34px 44px" align="center"'),
    ].join(''), 'background-color="#faf8f4" padding="0"'),

    section1([
      mjText('<div style="font-family: \'Playfair Display\', Georgia, serif; color:#ffffff; font-size:22px; line-height:30px; text-align:center; margin-bottom:20px;">Reserve your address on Sheikh Zayed Road.</div>', 'padding="40px 30px 0 30px" align="center"'),
      '<mj-button href="https://wa.me/971521230134?text=Hi%20Savoir%20Priv%C3%A9%20Properties%2C%20I%27d%20like%20more%20information%20on%20Raw%20District%20II%20Dubai." background-color="#c9a666" color="#141414" font-size="14px" font-weight="bold" letter-spacing="1px" text-transform="uppercase" border-radius="3px" inner-padding="15px 32px" align="center">Chat With Us On WhatsApp</mj-button>',
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; font-size:12px; color:#9a9a9a; text-align:center; margin-top:18px;">or call / message +971 52 123 0134</div>', 'padding="18px 30px 40px 30px" align="center"'),
    ].join(''), 'background-color="#141414" padding="0"'),

    section1([
      mjImage(logoFooter, 'align="center" width="150px" padding="34px 30px 16px 30px"'),
      mjText(`<div style="font-family: Arial, Helvetica, sans-serif; font-size:12px; color:#555555; line-height:20px; text-align:center;">
        Emaar Business Park, Building 4, Office 502, Dubai, UAE<br>
        ORN 25900<br>
        <a href="https://www.savoirproperties.com" target="_blank" style="color:#a4834a; text-decoration:none;">www.savoirproperties.com</a>
        &nbsp;|&nbsp;
        <a href="https://wa.me/971521230134" target="_blank" style="color:#a4834a; text-decoration:none;">+971 52 123 0134</a>
      </div>`, 'padding="0 30px 14px 30px" align="center"'),
      mjText(`<div style="font-family: Arial, Helvetica, sans-serif; font-size:10px; color:#aaaaaa; line-height:16px; max-width:520px; margin:0 auto; text-align:center;">
        This email is for informational purposes only and does not constitute an offer or financial advice. Prices, plans and completion dates are indicative, provided by the developer (Imtiaz Developments) and subject to change without notice. Savoir Privé Properties acts as a marketing agent, ORN 25900.
      </div>`, 'padding="0 30px 14px 30px" align="center"'),
      mjText('<div style="font-family: Arial, Helvetica, sans-serif; font-size:10px; color:#c7c7c7; text-align:center;">© Savoir Privé Properties. All rights reserved.</div>', 'padding="0 30px 30px 30px" align="center"'),
    ].join(''), 'background-color="#ffffff" padding="0"'),
  ];

  return `<mjml>
  <mj-head>
    <mj-title>${title}</mj-title>
    <mj-preview>${preheader}</mj-preview>
    <mj-font name="Playfair Display" href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&display=swap" />
    <mj-attributes>
      <mj-all font-family="Georgia, 'Times New Roman', serif" />
      <mj-text color="#2a2a2a" font-size="16px" line-height="1.6" />
      <mj-body background-color="#efece6" width="640px" />
      <mj-wrapper background-color="#ffffff" padding="0" />
    </mj-attributes>
    <mj-style>${css}</mj-style>
  </mj-head>
  <mj-body background-color="#efece6" width="640px">
    <mj-wrapper background-color="#ffffff" padding="0">
      ${bodySections.join('\n')}
    </mj-wrapper>
  </mj-body>
</mjml>`;
}

function ensureWrapperHierarchy(content) {
  if (!content || content.type !== 'page') return content;
  const children = content.children || [];
  const hasWrapper = children.some((c) => c.type === 'wrapper');
  if (hasWrapper) return content;

  const wrapper = {
    type: 'wrapper',
    data: { value: {} },
    attributes: {
      padding: '0px 0px 0px 0px',
      border: 'none',
      direction: 'ltr',
      'text-align': 'center',
      'background-color': '#ffffff',
    },
    children,
  };
  return { ...content, children: [wrapper] };
}

function writeThumbnail(heroSrc, outPath) {
  const match = heroSrc.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!match) throw new Error('Invalid hero image data URL');
  const bytes = Buffer.from(match[2], 'base64');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
}

function main() {
  const html = readFileSync(HTML_PATH, 'utf8');
  const images = extractImages(html);
  if (images.length < 9) {
    throw new Error(`Expected 9 embedded images, found ${images.length}`);
  }

  const mjml = sanitizeMjml(buildMjml(html, images));
  const content = ensureWrapperHierarchy(MjmlToJson(mjml));

  if (!content || content.type !== 'page') {
    throw new Error('MjmlToJson did not produce a valid page');
  }

  content.attributes = {
    ...content.attributes,
    'background-color': '#efece6',
    width: '640px',
  };

  const title = extractTitle(html);
  const preheader = extractPreheader(html);

  const template = {
    subject: title,
    subTitle: preheader,
    content,
  };

  mkdirSync(dirname(OUT_JSON), { recursive: true });
  writeFileSync(OUT_JSON, JSON.stringify(template));
  writeThumbnail(images[1].src, OUT_THUMB);

  const wrapper = content.children?.find((c) => c.type === 'wrapper');
  const sectionCount = wrapper?.children?.filter((c) => c.type === 'section')?.length ?? 0;
  const jsonSize = (JSON.stringify(template).length / 1024 / 1024).toFixed(2);

  console.log(`✓ Wrote ${OUT_JSON} (${jsonSize} MB, ${sectionCount} sections)`);
  console.log(`✓ Wrote ${OUT_THUMB}`);
}

main();
