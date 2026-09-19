import React, { useState } from 'react';
import { htmlBlockScope, sanitizeBlockHtml } from './htmlBlock';

const BLOCK_STYLES = {
  wrap: {
    fontFamily: 'Georgia, "Times New Roman", serif',
    color: '#1a1a1a',
    lineHeight: 1.55,
  },
  hero: { marginBottom: 24 },
  headline: {
    fontSize: 'clamp(1.5em, 3vw, 2em)',
    lineHeight: 1.15,
    margin: '0 0 10px',
    fontWeight: 700,
  },
  sub: { margin: 0, opacity: 0.85 },
  text: { whiteSpace: 'pre-wrap', margin: '0 0 20px', fontSize: '1.02em' },
  image: { margin: '0 0 20px', textAlign: 'center' },
  form: {
    background: 'rgba(255,255,255,0.55)',
    border: '1px solid rgba(0,0,0,0.08)',
    borderRadius: 12,
    padding: 16,
    margin: '0 0 20px',
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid rgba(0,0,0,0.18)',
    marginBottom: 12,
    fontSize: 14,
    boxSizing: 'border-box',
  },
  button: {
    display: 'inline-block',
    padding: '11px 20px',
    borderRadius: 8,
    border: 'none',
    color: '#fff',
    cursor: 'default',
    fontSize: 14,
    width: '100%',
  },
  placeholder: {
    margin: '0 0 20px',
    padding: '22px 16px',
    borderRadius: 10,
    border: '1px dashed rgba(0,0,0,0.25)',
    textAlign: 'center',
    fontSize: 13,
    opacity: 0.7,
  },
};

/** Convert a YouTube / Vimeo URL into an embed URL, mirroring the backend allow-list. */
export function videoEmbedUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let id = null;
  if (host === 'youtu.be') id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
  else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
    const m = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{6,})/);
    id = m ? m[1] : parsed.searchParams.get('v');
  }
  if (id && /^[A-Za-z0-9_-]{6,}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  if (['vimeo.com', 'player.vimeo.com'].includes(host)) {
    const m = parsed.pathname.match(/\/(?:video\/)?(\d{5,})/);
    if (m) return `https://player.vimeo.com/video/${m[1]}`;
  }
  return null;
}

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20}|transparent)$/i;
const clampInt = (v, min, max) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.max(min, Math.min(max, Math.round(Number(v)))));

/** React style object for a block's `css` settings. Mirrors LandingPageBlocks::inlineStyle on the backend. */
export function blockInlineStyle(css) {
  if (!css) return {};
  const out = {};
  const color = (v) => (typeof v === 'string' && COLOR_RE.test(v.trim()) ? v.trim() : null);
  let v;
  if ((v = color(css.background))) out.background = v;
  if ((v = color(css.color))) out.color = v;
  if (['left', 'center', 'right'].includes(css.text_align)) out.textAlign = css.text_align;
  if ((v = clampInt(css.font_size, 10, 96)) !== null) out.fontSize = v;
  ['Top', 'Right', 'Bottom', 'Left'].forEach((side) => {
    const n = clampInt(css[`padding_${side.toLowerCase()}`], 0, 200);
    if (n !== null) out[`padding${side}`] = n;
  });
  ['Top', 'Bottom'].forEach((side) => {
    const n = clampInt(css[`margin_${side.toLowerCase()}`], -100, 200);
    if (n !== null) out[`margin${side}`] = n;
  });
  if ((v = clampInt(css.border_radius, 0, 100)) !== null) out.borderRadius = v;
  if ((v = clampInt(css.border_width, 0, 20)) !== null && v > 0) out.border = `${v}px solid ${color(css.border_color) || 'currentColor'}`;
  if ((v = clampInt(css.max_width, 100, 1400)) !== null) { out.maxWidth = v; out.marginLeft = 'auto'; out.marginRight = 'auto'; }
  if (typeof css.custom === 'string' && css.custom.trim()) {
    css.custom.replace(/[<>{}]/g, '').replace(/(expression|behavior|@import|javascript:|-moz-binding)/gi, '')
      .split(';').forEach((decl) => {
        const i = decl.indexOf(':');
        if (i < 1) return;
        const prop = decl.slice(0, i).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        const val = decl.slice(i + 1).trim();
        if (prop && val) out[prop] = val;
      });
  }
  return out;
}

const HOVER_SHADOWS = { sm: '0 2px 8px rgba(15,23,42,0.10)', md: '0 8px 24px rgba(15,23,42,0.14)', lg: '0 18px 48px rgba(15,23,42,0.20)', none: 'none' };

/** Escape a block id for use inside a CSS selector. */
export const cssEscape = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '');

/** Hover declarations for a block, mirroring LandingPageBlocks::hoverStyle. */
export function hoverDeclarations(css) {
  const h = css?.hover;
  if (!h) return '';
  const out = [];
  const color = (v) => (typeof v === 'string' && COLOR_RE.test(v.trim()) ? v.trim() : null);
  let v;
  if ((v = color(h.background))) out.push(`background: ${v}`);
  if ((v = color(h.color))) out.push(`color: ${v}`);
  if ((v = color(h.border_color))) out.push(`border-color: ${v}`);
  const t = [];
  const lift = clampInt(h.lift, 0, 40);
  const scale = clampInt(h.scale, 80, 130);
  if (lift) t.push(`translateY(-${lift}px)`);
  if (scale !== null && scale !== 100) t.push(`scale(${scale / 100})`);
  if (t.length) out.push(`transform: ${t.join(' ')}`);
  const op = clampInt(h.opacity, 10, 100);
  if (op !== null && op !== 100) out.push(`opacity: ${op / 100}`);
  if (h.shadow && HOVER_SHADOWS[h.shadow]) out.push(`box-shadow: ${HOVER_SHADOWS[h.shadow]}`);
  return out.join('; ');
}

export function hoverTransition(css) {
  if (!hoverDeclarations(css)) return '';
  const ms = clampInt(css?.hover?.speed, 0, 1000) ?? 200;
  return `transition: background ${ms}ms ease, color ${ms}ms ease, border-color ${ms}ms ease, transform ${ms}ms ease, opacity ${ms}ms ease, box-shadow ${ms}ms ease`;
}

/** Effective style for a block on the given device: mobile overrides only replace keys that are set. */
export function blockDeviceStyle(block, mobile = false) {
  if (!mobile) return blockInlineStyle(block.css);
  const merged = { ...(block.css || {}) };
  Object.entries(block.css_mobile || {}).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') merged[k] = v;
  });
  return blockInlineStyle(merged);
}

/** Whether the block is hidden on the given device via its css settings. */
export function blockHiddenOn(block, mobile = false) {
  return !!(mobile ? block.css_mobile?.hidden : block.css?.hidden);
}

const Burger = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>;

/** Testimonial items for a block, accepting the legacy single-quote shape. */
export function testimonialItems(block) {
  const raw = Array.isArray(block.testimonials) && block.testimonials.length
    ? block.testimonials
    : [{ quote: block.quote || '', author: block.author || '', role: block.role || '', avatar: block.avatar || '' }];
  return raw
    .map((t) => ({ quote: String(t.quote || '').trim(), author: String(t.author || '').trim(), role: String(t.role || '').trim(), avatar: String(t.avatar || '').trim(), color: t.color || '', links: Array.isArray(t.links) ? t.links : [] }))
    .filter((t) => t.quote || t.author);
}

const SOCIAL_PATHS = {
  facebook: 'M14 8h3V4h-3c-2.8 0-5 2.2-5 5v2H6v4h3v7h4v-7h3l1-4h-4V9c0-.6.4-1 1-1z',
  twitter: 'M18.2 2h3.4l-7.4 8.5L23 22h-6.8l-5.3-6.9L4.8 22H1.4l7.9-9.1L1 2h7l4.8 6.3L18.2 2zm-1.2 18h1.9L7.1 4H5.1l11.9 16z',
  linkedin: 'M6.9 8.5H3.2V21h3.7V8.5zM5 3a2.1 2.1 0 100 4.3A2.1 2.1 0 005 3zm16 11.2c0-3.6-1.9-5.3-4.5-5.3-2 0-2.9 1.1-3.4 1.9V8.5H9.4V21h3.7v-6.9c0-1.8.3-3.6 2.6-3.6 2.2 0 2.2 2.1 2.2 3.7V21H21v-6.8z',
  instagram: 'M12 7a5 5 0 100 10 5 5 0 000-10zm0 8.2a3.2 3.2 0 110-6.4 3.2 3.2 0 010 6.4zM17.3 5.5a1.2 1.2 0 100 2.4 1.2 1.2 0 000-2.4zM21 8.3c-.1-1.6-.4-3-1.6-4.2S16.8 2.6 15.2 2.5c-1.7-.1-6.7-.1-8.4 0-1.6.1-3 .4-4.2 1.6S1.1 6.7 1 8.3c-.1 1.7-.1 6.7 0 8.4.1 1.6.4 3 1.6 4.2s2.6 1.5 4.2 1.6c1.7.1 6.7.1 8.4 0 1.6-.1 3-.4 4.2-1.6s1.5-2.6 1.6-4.2c.1-1.7.1-6.7 0-8.4zm-2.2 10.2c-.3.9-1 1.5-1.9 1.9-1.3.5-4.4.4-5.9.4s-4.6.1-5.9-.4c-.9-.3-1.5-1-1.9-1.9-.5-1.3-.4-4.4-.4-5.9s-.1-4.6.4-5.9c.3-.9 1-1.5 1.9-1.9 1.3-.5 4.4-.4 5.9-.4s4.6-.1 5.9.4c.9.3 1.5 1 1.9 1.9.5 1.3.4 4.4.4 5.9s.1 4.6-.4 5.9z',
  youtube: 'M23 7.2a2.9 2.9 0 00-2-2C19.2 4.7 12 4.7 12 4.7s-7.2 0-9 .5a2.9 2.9 0 00-2 2C.5 9 .5 12 .5 12s0 3 .5 4.8a2.9 2.9 0 002 2c1.8.5 9 .5 9 .5s7.2 0 9-.5a2.9 2.9 0 002-2c.5-1.8.5-4.8.5-4.8s0-3-.5-4.8zM9.7 15.1V8.9l6 3.1-6 3.1z',
};

function SocialIcon({ label }) {
  const l = String(label || '').toLowerCase();
  const key = Object.keys(SOCIAL_PATHS).find((k) => l.includes(k)) || (l === 'x' ? 'twitter' : null);
  if (key) return <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={SOCIAL_PATHS[key]} /></svg>;
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1" /><path d="M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" /></svg>;
}

const RICH_TAGS = {
  B: ['style'], STRONG: ['style'], I: ['style'], EM: ['style'], U: ['style'], S: ['style'],
  BR: [], P: ['style'], SPAN: ['style'], A: ['href', 'style'], UL: ['style'], OL: ['style'],
  LI: ['style'], H2: ['style'], H3: ['style'], H4: ['style'], BLOCKQUOTE: ['style'], CODE: [], SMALL: ['style'],
};
const RICH_ALIASES = { DIV: 'p', STRIKE: 's', FONT: 'span' };
const RICH_STYLE_PROPS = ['color', 'background-color', 'text-align'];

/** Keep only the inline CSS a rich text run may carry. */
function richStyle(style) {
  return String(style || '').split(';').map((decl) => {
    const i = decl.indexOf(':');
    if (i < 1) return null;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const val = decl.slice(i + 1).trim();
    if (!RICH_STYLE_PROPS.includes(prop)) return null;
    if (prop === 'text-align') return ['left', 'center', 'right', 'justify'].includes(val.toLowerCase()) ? `${prop}: ${val.toLowerCase()}` : null;
    return COLOR_RE.test(val) ? `${prop}: ${val}` : null;
  }).filter(Boolean).join('; ');
}

/** Mirror of LandingPageBlocks::richText so the canvas shows exactly what will publish. */
export function sanitizeRich(html) {
  const raw = String(html || '').trim();
  if (!raw) return '';
  const doc = new DOMParser().parseFromString(`<div id="r">${raw}</div>`, 'text/html');
  const root = doc.getElementById('r');
  const walk = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 3) return;
      if (child.nodeType !== 1) { child.remove(); return; }
      let el = child;
      if (RICH_ALIASES[el.tagName]) {
        const renamed = doc.createElement(RICH_ALIASES[el.tagName]);
        Array.from(el.attributes).forEach((a) => renamed.setAttribute(a.name, a.value));
        while (el.firstChild) renamed.appendChild(el.firstChild);
        el.replaceWith(renamed);
        el = renamed;
      }
      walk(el);
      const tag = el.tagName;
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM'].includes(tag)) { el.remove(); return; }
      if (!(tag in RICH_TAGS)) {
        while (el.firstChild) node.insertBefore(el.firstChild, el);
        el.remove();
        return;
      }
      Array.from(el.attributes).forEach((a) => {
        if (!RICH_TAGS[tag].includes(a.name.toLowerCase())) el.removeAttribute(a.name);
      });
      if (el.hasAttribute('style')) {
        const st = richStyle(el.getAttribute('style'));
        if (st) el.setAttribute('style', st); else el.removeAttribute('style');
      }
      if (tag === 'A') {
        const href = String(el.getAttribute('href') || '').trim();
        if (!/^(https?:)?\/\//i.test(href) && !/^(mailto:|tel:|\/|#)/i.test(href)) el.removeAttribute('href');
      }
    });
  };
  walk(root);
  return root.innerHTML.trim();
}

const isColor = (v) => typeof v === 'string' && COLOR_RE.test(v.trim());

/** Wave-style card: quote on top, coloured curved footer with photo, name and social icons. */
function WaveTestimonialCard({ t, accent, padding = 22, colors = {} }) {
  const wave = isColor(t.color) ? t.color : (isColor(colors.wave_color) ? colors.wave_color : accent);
  const bg = isColor(colors.card_bg) ? colors.card_bg : '#fff';
  const text = isColor(colors.card_text) ? colors.card_text : 'inherit';
  const quote = isColor(colors.quote_color) ? colors.quote_color : wave;
  const waveText = isColor(colors.wave_text) ? colors.wave_text : '#fff';
  const links = (t.links || []).filter((l) => l.label);
  const avatarStyle = { width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', marginTop: -42, border: `4px solid ${bg}`, boxShadow: '0 4px 12px rgba(0,0,0,0.15)', position: 'relative', zIndex: 1, background: wave, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.3em' };
  return (
    <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, padding: 0, borderRadius: 14, overflow: 'hidden', background: bg, color: text, border: '1px solid rgba(0,0,0,0.08)', boxShadow: '0 6px 20px rgba(0,0,0,0.05)', textAlign: 'center' }}>
      <div style={{ padding, paddingBottom: 8, flex: 1, display: 'flex', flexDirection: 'column' }}>
        <span aria-hidden="true" style={{ display: 'block', fontSize: '3.2em', lineHeight: 0.6, height: '0.5em', marginBottom: 14, textAlign: 'left', color: quote, fontFamily: 'Georgia, serif' }}>“</span>
        {t.quote ? <blockquote style={{ margin: 0, fontSize: '0.98em', lineHeight: 1.6, textAlign: 'left', flex: 1 }}>{t.quote}</blockquote> : null}
      </div>
      <div style={{ position: 'relative', marginTop: 40, color: waveText }}>
        <svg viewBox="0 0 500 60" preserveAspectRatio="none" aria-hidden="true" style={{ display: 'block', width: '100%', height: 60, position: 'absolute', left: 0, top: -59 }}><path d="M0,38 C120,70 320,-10 500,30 L500,60 L0,60 Z" fill={wave} /></svg>
        <div style={{ background: wave, padding: '0 16px 18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          {t.avatar ? <img src={t.avatar} alt={t.author} style={avatarStyle} /> : <span style={avatarStyle}>{(t.author || '?').charAt(0).toUpperCase()}</span>}
          {t.author ? <strong style={{ display: 'block', marginTop: 6 }}>{t.author}</strong> : null}
          {t.role ? <small style={{ display: 'block', opacity: 0.85, fontSize: '0.85em' }}>{t.role}</small> : null}
          {links.length ? (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              {links.map((l, i) => <span key={i} title={l.label} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: '50%', background: 'rgba(255,255,255,0.18)' }}><SocialIcon label={l.label} /></span>)}
            </div>
          ) : null}
        </div>
      </div>
    </figure>
  );
}

function TestimonialCard({ t, accent, padding = 22, colors = {}, variant = 'classic' }) {
  if (variant === 'wave') return <WaveTestimonialCard t={t} accent={accent} padding={padding} colors={colors} />;
  const bg = isColor(colors.card_bg) ? colors.card_bg : 'rgba(255,255,255,0.7)';
  const text = isColor(colors.card_text) ? colors.card_text : 'inherit';
  return (
    <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minWidth: 0, padding, borderRadius: 14, background: bg, color: text, border: '1px solid rgba(0,0,0,0.08)', boxShadow: '0 6px 20px rgba(0,0,0,0.05)', boxSizing: 'border-box' }}>
      <div style={{ color: '#f59e0b', letterSpacing: 2, fontSize: '0.9em' }} aria-hidden="true">★★★★★</div>
      {t.quote ? <blockquote style={{ margin: 0, fontSize: '1.02em', lineHeight: 1.55, flex: 1 }}>“{t.quote}”</blockquote> : null}
      {(t.author || t.avatar) ? (
        <figcaption style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {t.avatar
            ? <img src={t.avatar} alt={t.author} style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
            : <span style={{ width: 48, height: 48, borderRadius: '50%', background: accent, color: '#fff', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(t.author || '?').charAt(0).toUpperCase()}</span>}
          <span>
            {t.author ? <strong style={{ display: 'block', fontSize: '0.98em' }}>{t.author}</strong> : null}
            {t.role ? <small style={{ display: 'block', opacity: 0.7, fontSize: '0.85em' }}>{t.role}</small> : null}
          </span>
        </figcaption>
      ) : null}
    </figure>
  );
}

/** Generic one-at-a-time carousel used by the swiper and testimonial blocks in the canvas. */
function Carousel({ slides, accent, frameStyle }) {
  const [i, setI] = useState(0);
  const idx = Math.min(i, slides.length - 1);
  const btn = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 40, height: 40, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,0.9)', color: '#111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', zIndex: 1 };
  return (
    <div style={{ margin: '0 0 24px' }}>
      <div style={{ position: 'relative', display: 'grid', ...frameStyle }}>
        {slides.map((sl, j) => (
          <div key={j} style={{ gridArea: '1 / 1', display: 'flex', visibility: j === idx ? 'visible' : 'hidden' }} aria-hidden={j !== idx}>
            {sl}
          </div>
        ))}
        {slides.length > 1 ? (
          <>
            <button type="button" style={{ ...btn, left: 10 }} aria-label="Previous" onClick={() => setI((idx - 1 + slides.length) % slides.length)}>‹</button>
            <button type="button" style={{ ...btn, right: 10 }} aria-label="Next" onClick={() => setI((idx + 1) % slides.length)}>›</button>
          </>
        ) : null}
      </div>
      {slides.length > 1 ? (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
          {slides.map((_, j) => <span key={j} style={{ width: 8, height: 8, borderRadius: '50%', background: j === idx ? accent : 'rgba(0,0,0,0.25)' }} />)}
        </div>
      ) : null}
    </div>
  );
}

function SwiperPreview({ block, accent }) {
  const slides = (block.slides || []).filter((sl) => sl.image || sl.title || sl.text);
  const [i, setI] = useState(0);
  if (slides.length === 0) return <div style={BLOCK_STYLES.placeholder}>Swiper — add slides in the panel</div>;
  const idx = Math.min(i, slides.length - 1);
  const sl = slides[idx];
  const btn = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 40, height: 40, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,0.9)', color: '#111', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' };
  return (
    <div style={{ margin: '0 0 24px' }}>
      <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', minHeight: Number(block.slide_height) >= 120 ? Math.min(900, Number(block.slide_height)) : 220, background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'flex-end' }}>
        {sl.image ? <img src={sl.image} alt={sl.title || ''} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
        {(sl.title || sl.text) ? (
          <div style={{ position: 'relative', padding: 20, width: '100%', background: sl.image ? 'linear-gradient(to top, rgba(0,0,0,0.65), rgba(0,0,0,0))' : 'none', color: sl.image ? '#fff' : 'inherit' }}>
            {sl.title ? <h3 style={{ margin: '0 0 4px', fontSize: '1.2em' }}>{sl.title}</h3> : null}
            {sl.text ? <p style={{ margin: 0, fontSize: '0.95em', opacity: 0.9 }}>{sl.text}</p> : null}
          </div>
        ) : null}
        {slides.length > 1 ? (
          <>
            <button type="button" style={{ ...btn, left: 10 }} aria-label="Previous" onClick={() => setI((idx - 1 + slides.length) % slides.length)}>‹</button>
            <button type="button" style={{ ...btn, right: 10 }} aria-label="Next" onClick={() => setI((idx + 1) % slides.length)}>›</button>
          </>
        ) : null}
      </div>
      {slides.length > 1 ? (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
          {slides.map((_, j) => <span key={j} style={{ width: 8, height: 8, borderRadius: '50%', background: j === idx ? accent : 'rgba(0,0,0,0.25)' }} />)}
        </div>
      ) : null}
    </div>
  );
}

/** Page-level theme derived from styles + form settings. */
export function resolvePageTheme({ styles = {}, formSettings = {}, requireGdpr = false, workspaceGdprText = '', workspacePrivacyUrl = '' }) {
  const accent = styles.accent || '#0f6b5c';
  return {
    bg: styles.background || '#f7f4ef',
    text: styles.text_color || '#1a1a1a',
    accent,
    formBtnColor: formSettings.button_color || accent,
    font: styles.font || 'Georgia, "Times New Roman", serif',
    maxWidth: styles.max_width || 640,
    gdprText: (formSettings.gdpr_consent_text || '').trim()
      || (workspaceGdprText || '').trim()
      || 'I agree to receive emails and accept the privacy policy.',
    privacyUrl: (formSettings.privacy_policy_url || '').trim() || (workspacePrivacyUrl || '').trim(),
    showGdpr: requireGdpr || !!(formSettings.gdpr_consent_text || '').trim(),
  };
}

/** Renders one block's content (no selection chrome). Shared by the preview and the builder canvas. */
export const FULL_BLEED_TYPES = ['header', 'footer', 'copyright'];

export function LandingBlock({ block, theme, formSettings = {}, first = false, mobile = false }) {
  const { accent, formBtnColor, showGdpr, gdprText, privacyUrl } = theme;

  switch (block.type) {
    case 'hero':
      return (
        <section style={{ ...BLOCK_STYLES.hero, textAlign: block.align === 'left' ? 'left' : 'center' }}>
          {block.background_image ? (
            <div style={{ borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
              <img src={block.background_image} alt="" style={{ width: '100%', display: 'block' }} />
            </div>
          ) : null}
          {block.headline ? <h1 style={BLOCK_STYLES.headline}>{block.headline}</h1> : null}
          {block.subheadline ? <p style={BLOCK_STYLES.sub}>{block.subheadline}</p> : null}
        </section>
      );

    case 'text':
      if (block.format === 'rich') {
        return <div style={{ ...BLOCK_STYLES.text, whiteSpace: 'normal' }} className="lp-rich" dangerouslySetInnerHTML={{ __html: sanitizeRich(block.body) }} />;
      }
      return <div style={BLOCK_STYLES.text}>{block.body || ''}</div>;

    case 'html': {
      // Imported markup keeps its own styles; they are scoped to this block so
      // they cannot escape into the rest of the page or the editor chrome.
      const scope = htmlBlockScope(block);
      const markup = sanitizeBlockHtml(block.html, scope);
      if (!markup) return <div style={BLOCK_STYLES.placeholder}>HTML — paste or upload markup in the panel</div>;
      return <div className={`lp-html ${scope.slice(1)}`} dangerouslySetInnerHTML={{ __html: markup }} />;
    }

    case 'image':
      if (!block.url) return <div style={BLOCK_STYLES.placeholder}>Image — pick a file or paste a URL in the panel</div>;
      return (
        <div style={BLOCK_STYLES.image}>
          <img
            src={block.url}
            alt={block.alt || ''}
            style={{ maxWidth: block.width ? Number(block.width) : '100%', width: '100%', height: 'auto', borderRadius: 8 }}
          />
        </div>
      );

    case 'button':
      return (
        <div style={{ margin: '0 0 20px', textAlign: 'center' }}>
          <span
            style={{
              ...BLOCK_STYLES.button,
              width: 'auto',
              background: block.style === 'secondary' ? 'transparent' : accent,
              color: block.style === 'secondary' ? accent : '#fff',
              border: block.style === 'secondary' ? `2px solid ${accent}` : 'none',
            }}
          >
            {block.label || 'Button'}
          </span>
        </div>
      );

    case 'video': {
      const embed = videoEmbedUrl(block.url);
      if (!embed) return <div style={BLOCK_STYLES.placeholder}>Video — paste a YouTube or Vimeo link in the panel</div>;
      return (
        <div style={{ margin: '0 0 20px' }}>
          <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden', background: 'rgba(0,0,0,0.08)' }}>
            <iframe
              src={embed}
              title={block.caption || 'Video'}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, pointerEvents: 'none' }}
              allow="encrypted-media; picture-in-picture"
            />
          </div>
          {block.caption ? <div style={{ marginTop: 8, textAlign: 'center', fontSize: '0.9em', opacity: 0.75 }}>{block.caption}</div> : null}
        </div>
      );
    }

    case 'features': {
      const items = (block.items || []).filter((i) => i.title || i.text);
      const cols = mobile ? (Number(block.columns_mobile) === 2 ? 2 : 1) : Math.max(1, Math.min(4, Number(block.columns) || 2));
      return (
        <section style={{ margin: '0 0 24px' }}>
          {block.heading ? <h2 style={{ fontSize: '1.4em', margin: '0 0 16px', textAlign: 'center' }}>{block.heading}</h2> : null}
          {items.length === 0 ? (
            <div style={BLOCK_STYLES.placeholder}>Features — add items in the panel</div>
          ) : (
            <div style={{ display: 'grid', gap: 20, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
              {items.map((item, i) => (
                <div key={i}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, marginBottom: 10, background: `${accent}26`, color: accent, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                  </div>
                  {item.title ? <h3 style={{ fontSize: '1.05em', margin: '0 0 6px' }}>{item.title}</h3> : null}
                  {item.text ? <p style={{ margin: 0, fontSize: '0.95em', opacity: 0.85 }}>{item.text}</p> : null}
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'testimonial': {
      const items = testimonialItems(block);
      if (items.length === 0) return <div style={BLOCK_STYLES.placeholder}>Testimonials — add people in the panel</div>;
      const pad = block.card_padding === null || block.card_padding === undefined || block.card_padding === '' ? 22 : Math.max(0, Math.min(80, Number(block.card_padding)));
      const cardProps = { accent, padding: pad, variant: block.card_style === 'wave' ? 'wave' : 'classic', colors: block };
      if (block.layout === 'swiper' && items.length > 1) {
        return <Carousel accent={accent} frameStyle={{ padding: '4px 4px 8px' }} slides={items.map((t, i) => <TestimonialCard key={i} t={t} {...cardProps} />)} />;
      }
      const cardW = Number(block.card_width) >= 200 ? Math.min(800, Number(block.card_width)) : null;
      if (cardW && !mobile) {
        return (
          <div style={{ margin: '0 0 28px', display: 'grid', gap: 16, gridTemplateColumns: `repeat(auto-fit, min(${cardW}px, 100%))`, gridAutoRows: '1fr', justifyContent: 'center' }}>
            {items.map((t, i) => <TestimonialCard key={i} t={t} {...cardProps} />)}
          </div>
        );
      }
      const perRow = Number(block.per_row) >= 1 ? Math.min(4, Number(block.per_row)) : null;
      const cols = mobile ? (Number(block.per_row_mobile) === 2 ? 2 : 1) : (perRow || (items.length === 1 ? 1 : 2));
      return (
        <div style={{ margin: '0 0 28px', display: 'grid', gap: 16, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: '1fr' }}>
          {items.map((t, i) => <TestimonialCard key={i} t={t} {...cardProps} />)}
        </div>
      );
    }

    case 'divider':
      return <hr style={{ border: 0, borderTop: '1px solid rgba(0,0,0,0.12)', margin: '8px 0 24px' }} />;

    case 'spacer':
      return <div style={{ height: Math.max(8, Math.min(240, Number(block.height) || 40)) }} aria-hidden="true" />;

    case 'header': {
      const links = (block.links || []).filter((l) => l.label);
      const cta = block.cta_label ? block.cta_label : null;
      return (
        <header style={{ margin: 0, background: 'rgba(255,255,255,0.7)', borderBottom: '1px solid rgba(0,0,0,0.08)', position: 'relative' }}>
          <div style={{ maxWidth: theme.maxWidth, margin: '0 auto', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 16, boxSizing: 'border-box' }}>
          {block.sticky ? <span style={{ position: 'absolute', top: 4, right: 8, fontSize: 10, opacity: 0.55, letterSpacing: 0.5 }}>STICKY</span> : null}
          <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: '1.05em', marginRight: 'auto' }}>
            {block.logo_image ? <img src={block.logo_image} alt="" style={{ height: 32, width: 'auto', display: 'block' }} /> : null}
            {block.logo_text || (!block.logo_image ? 'Brand' : '')}
          </span>
          {!mobile ? (
            <>
              <nav style={{ display: 'flex', alignItems: 'center', gap: 22, fontSize: '0.95em', opacity: 0.85 }}>
                {links.map((l, i) => <span key={i}>{l.label}</span>)}
              </nav>
              {cta ? <span style={{ background: accent, color: '#fff', padding: '9px 16px', borderRadius: 8, fontSize: '0.95em' }}>{cta}</span> : null}
            </>
          ) : null}
          {(links.length || cta) ? <span style={{ display: 'flex', opacity: mobile ? 1 : 0.5 }} title={mobile ? 'Opens the side drawer' : 'Collapses to a menu on phones'}><Burger /></span> : null}
          </div>
        </header>
      );
    }

    case 'swiper':
      return <SwiperPreview block={block} accent={accent} />;

    case 'list': {
      const entries = (block.entries || []).map((e) => String(e || '').trim()).filter(Boolean);
      const style = block.list_style || 'bullet';
      if (entries.length === 0) return <div style={BLOCK_STYLES.placeholder}>List — add items in the panel</div>;
      const Tag = style === 'number' ? 'ol' : 'ul';
      return (
        <div style={{ margin: '0 0 24px' }}>
          {block.heading ? <h2 style={{ fontSize: '1.3em', margin: '0 0 10px' }}>{block.heading}</h2> : null}
          <Tag style={{ margin: 0, paddingLeft: style === 'check' ? 0 : '1.4em', listStyle: style === 'check' ? 'none' : undefined, fontSize: '1.02em' }}>
            {entries.map((e, i) => (
              <li key={i} style={{ margin: '0 0 8px', display: style === 'check' ? 'flex' : undefined, gap: 10, alignItems: 'flex-start' }}>
                {style === 'check' ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 4 }}><path d="M20 6L9 17l-5-5" /></svg> : null}
                <span>{e}</span>
              </li>
            ))}
          </Tag>
        </div>
      );
    }

    case 'footer': {
      const cols = (block.footer_columns || []).filter((c) => c.heading || (c.links || []).some((l) => l.label));
      const social = (block.social || []).filter((l) => l.label);
      const dark = block.theme === 'dark';
      return (
        <footer style={{ margin: 0, padding: '40px 0 28px', borderTop: dark ? 0 : '1px solid rgba(0,0,0,0.08)', background: dark ? '#0f172a' : 'rgba(0,0,0,0.035)', color: dark ? '#e2e8f0' : 'inherit' }}>
          <div style={{ maxWidth: theme.maxWidth, margin: '0 auto', padding: '0 20px', boxSizing: 'border-box', display: 'grid', gap: 28, gridTemplateColumns: mobile ? '1fr' : `minmax(0, 1.4fr) repeat(${cols.length}, minmax(0, 1fr))` }}>
            <div>
              {(block.logo_text || block.logo_image) ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: '1.05em', marginBottom: 10 }}>
                  {block.logo_image ? <img src={block.logo_image} alt="" style={{ height: 32, width: 'auto', display: 'block' }} /> : null}
                  {block.logo_text}
                </div>
              ) : null}
              {block.description ? <p style={{ margin: 0, fontSize: '0.95em', opacity: 0.8, maxWidth: '36em' }}>{block.description}</p> : null}
              {social.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                  {social.map((l, i) => <span key={i} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '0 12px', borderRadius: 999, border: '1px solid currentColor', fontSize: '0.85em', opacity: 0.85 }}>{l.label}</span>)}
                </div>
              ) : null}
            </div>
            {cols.map((c, i) => (
              <div key={i}>
                {c.heading ? <h4 style={{ margin: '0 0 10px', fontSize: '0.9em', textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.7 }}>{c.heading}</h4> : null}
                {(c.links || []).filter((l) => l.label).map((l, j) => <div key={j} style={{ padding: '4px 0', fontSize: '0.95em', opacity: 0.9 }}>{l.label}</div>)}
              </div>
            ))}
          </div>
        </footer>
      );
    }

    case 'popup': {
      // On the canvas a popup is drawn open so it can be edited in place.
      const kids = Array.isArray(block.children) ? block.children : [];
      const w = Number(block.container_width) >= 320 ? Math.min(1400, Number(block.container_width)) : 520;
      const trig = block.trigger || 'button';
      const when = { button: 'when the button is clicked', load: `${block.delay ?? 3}s after the page loads`, exit: 'when the visitor moves to leave', scroll: 'halfway down the page' }[trig];
      return (
        <div style={{ margin: '0 0 24px' }}>
          {trig === 'button' ? (
            <div style={{ textAlign: 'center', marginBottom: 14 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 22px', borderRadius: 8, background: accent, color: '#fff' }}>{block.trigger_label || 'Open'}</span>
            </div>
          ) : null}
          <div style={{ maxWidth: w, margin: '0 auto', position: 'relative', borderRadius: 14, padding: 28, background: 'rgba(255,255,255,0.85)', boxShadow: '0 18px 48px rgba(15,23,42,0.18)', border: '1px solid rgba(0,0,0,0.08)' }}>
            <span style={{ position: 'absolute', top: 8, right: 12, fontSize: 20, opacity: 0.5 }} aria-hidden="true">×</span>
            <div style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.5, marginBottom: 10 }}>Popup · opens {when}</div>
            {block.title ? <h2 style={{ margin: '0 0 16px', fontSize: '1.4em' }}>{block.title}</h2> : null}
            {kids.length === 0
              ? <div style={BLOCK_STYLES.placeholder}>Popup — drop blocks here</div>
              : kids.map((c) => <div key={c.id} style={blockInlineStyle(c.css)}><LandingBlock block={c} theme={theme} formSettings={formSettings} mobile={mobile} /></div>)}
          </div>
        </div>
      );
    }

    case 'container': {
      // The builder canvas renders children itself (they need drop targets); this is the static preview path.
      const kids = Array.isArray(block.children) ? block.children : [];
      const w = Number(block.container_width) >= 320 ? Math.min(1400, Number(block.container_width)) : null;
      const cc = Math.max(1, Math.min(4, Number(block.columns) || 1));
      const cg = block.gap === null || block.gap === undefined || block.gap === '' ? 20 : Math.max(0, Math.min(80, Number(block.gap)));
      return (
        <div style={{ maxWidth: w || undefined, margin: '0 auto', ...(cc > 1 && !mobile ? { display: 'grid', gridTemplateColumns: `repeat(${cc}, minmax(0, 1fr))`, gap: cg, alignItems: 'start' } : {}) }}>
          {kids.map((c) => <div key={c.id} style={blockInlineStyle(c.css)}><LandingBlock block={c} theme={theme} formSettings={formSettings} mobile={mobile} /></div>)}
        </div>
      );
    }

    case 'copyright': {
      const text = (String(block.text || '').trim() || '© {year} All rights reserved.').replace(/\{year\}/gi, String(new Date().getFullYear()));
      return <div style={{ textAlign: 'center', fontSize: '0.85em', opacity: 0.7, padding: '12px 20px', margin: '0 auto', maxWidth: theme.maxWidth, boxSizing: 'border-box' }}>{text}</div>;
    }

    case 'accordion': {
      const faqs = (block.faqs || []).filter((f) => f.q);
      if (faqs.length === 0) return <div style={BLOCK_STYLES.placeholder}>FAQ — add questions in the panel</div>;
      return (
        <div style={{ margin: '0 0 24px' }}>
          {block.heading ? <h2 style={{ fontSize: '1.4em', margin: '0 0 16px', textAlign: 'center' }}>{block.heading}</h2> : null}
          {faqs.map((f, i) => (
            <details key={i} open={i === 0 && !!block.open_first} style={{ border: '1px solid rgba(0,0,0,0.1)', borderRadius: 10, marginBottom: 10, background: 'rgba(255,255,255,0.5)', overflow: 'hidden' }}>
              <summary style={{ cursor: 'pointer', padding: '16px 18px', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>{f.q}</summary>
              {f.a ? <div style={{ padding: '0 18px 16px', opacity: 0.85 }}>{f.a}</div> : null}
            </details>
          ))}
        </div>
      );
    }

    case 'stats': {
      const items = (block.stats || []).filter((x) => x.value || x.label);
      if (items.length === 0) return <div style={BLOCK_STYLES.placeholder}>Stats — add numbers in the panel</div>;
      const cols = mobile ? 1 : Math.max(1, Math.min(4, Number(block.columns) || Math.min(4, items.length)));
      return (
        <div style={{ margin: '0 0 28px', display: 'grid', gap: 20, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, textAlign: 'center' }}>
          {items.map((x, i) => (
            <div key={i}>
              {x.value ? <div style={{ fontSize: '2.2em', fontWeight: 700, lineHeight: 1.1, color: accent }}>{x.value}</div> : null}
              {x.label ? <div style={{ fontSize: '0.92em', opacity: 0.75, marginTop: 4 }}>{x.label}</div> : null}
            </div>
          ))}
        </div>
      );
    }

    case 'logos': {
      const items = (block.logos || []).filter((x) => x.image);
      if (items.length === 0) return <div style={BLOCK_STYLES.placeholder}>Logos — add images in the panel</div>;
      const logoH = Number(block.logo_height) >= 16 ? Math.min(160, Number(block.logo_height)) : 40;
      const logoGap = block.gap === null || block.gap === undefined || block.gap === '' ? 32 : Math.max(0, Math.min(80, Number(block.gap)));
      return (
        <div style={{ margin: '0 0 28px', textAlign: 'center' }}>
          {block.heading ? <h2 style={{ fontSize: '0.9em', textTransform: 'uppercase', letterSpacing: '0.08em', opacity: 0.6, margin: '0 0 16px', fontWeight: 600 }}>{block.heading}</h2> : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: logoGap }}>
            {items.map((x, i) => (
              <img key={i} src={x.image} alt={x.alt || ''} style={{ maxHeight: logoH, width: 'auto', height: 'auto', display: 'block', filter: block.grayscale ? 'grayscale(1)' : undefined, opacity: block.grayscale ? 0.6 : 0.85 }} />
            ))}
          </div>
        </div>
      );
    }

    case 'pricing': {
      const plans = (block.plans || []).filter((p) => p.name || p.price);
      if (plans.length === 0) return <div style={BLOCK_STYLES.placeholder}>Pricing — add plans in the panel</div>;
      const cols = mobile ? 1 : Math.max(1, Math.min(4, Number(block.columns) || plans.length));
      return (
        <div style={{ margin: '0 0 28px' }}>
          {block.heading ? <h2 style={{ fontSize: '1.4em', margin: '0 0 20px', textAlign: 'center' }}>{block.heading}</h2> : null}
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, alignItems: 'stretch' }}>
            {plans.map((p, i) => (
              <div key={i} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, padding: '26px 22px', borderRadius: 14, background: 'rgba(255,255,255,0.7)', border: p.featured ? `2px solid ${accent}` : '1px solid rgba(0,0,0,0.1)', boxShadow: p.featured ? '0 10px 30px rgba(0,0,0,0.08)' : undefined }}>
                {p.featured ? <span style={{ position: 'absolute', top: -11, left: '50%', transform: 'translateX(-50%)', background: accent, color: '#fff', fontSize: '0.72em', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '3px 12px', borderRadius: 999, whiteSpace: 'nowrap' }}>Most popular</span> : null}
                {p.name ? <div style={{ fontWeight: 700, fontSize: '1.05em' }}>{p.name}</div> : null}
                {p.price ? <div style={{ fontSize: '2.1em', fontWeight: 700, lineHeight: 1 }}>{p.price}{p.period ? <span style={{ fontSize: '0.42em', fontWeight: 400, opacity: 0.7, marginLeft: 4 }}>{p.period}</span> : null}</div> : null}
                {p.description ? <p style={{ fontSize: '0.92em', opacity: 0.8, margin: 0 }}>{p.description}</p> : null}
                <ul style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', fontSize: '0.95em', flex: 1 }}>
                  {(p.features || []).filter(Boolean).map((f, j) => (
                    <li key={j} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginBottom: 9 }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 4 }}><path d="M20 6L9 17l-5-5" /></svg>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {p.cta_label ? <span style={{ display: 'inline-block', textAlign: 'center', width: '100%', background: accent, color: '#fff', borderRadius: 8, padding: '12px 22px', fontSize: '1em' }}>{p.cta_label}</span> : null}
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'cta': {
      if (!block.heading && !block.cta_label) return <div style={BLOCK_STYLES.placeholder}>Call to action — add a heading in the panel</div>;
      const left = block.align === 'left';
      return (
        <div style={{ margin: '0 0 28px', padding: '40px 28px', borderRadius: 16, background: accent, color: '#fff', textAlign: left ? 'left' : 'center' }}>
          {block.heading ? <h2 style={{ margin: '0 0 10px', fontSize: '1.7em', lineHeight: 1.2 }}>{block.heading}</h2> : null}
          {block.subheadline ? <p style={{ margin: '0 0 20px', opacity: 0.9, fontSize: '1.02em' }}>{block.subheadline}</p> : null}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: left ? 'flex-start' : 'center' }}>
            {block.cta_label ? <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 22px', borderRadius: 8, background: '#fff', color: accent }}>{block.cta_label}</span> : null}
            {block.secondary_label ? <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 22px', borderRadius: 8, border: '1px solid currentColor' }}>{block.secondary_label}</span> : null}
          </div>
        </div>
      );
    }

    case 'gallery': {
      const imgs = (block.images || []).filter((x) => x.image);
      if (imgs.length === 0) return <div style={BLOCK_STYLES.placeholder}>Gallery — add images in the panel</div>;
      const cols = mobile ? 2 : Math.max(1, Math.min(6, Number(block.columns) || 3));
      const gap = block.gap === null || block.gap === undefined || block.gap === '' ? 12 : Math.max(0, Math.min(40, Number(block.gap)));
      return (
        <div style={{ margin: '0 0 28px', display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
          {imgs.map((x, i) => <img key={i} src={x.image} alt={x.alt || ''} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 10, display: 'block' }} />)}
        </div>
      );
    }

    case 'form':
      return (
        <div style={BLOCK_STYLES.form}>
          {formSettings.collect_first_name ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>First name</div>
              <input style={BLOCK_STYLES.input} disabled placeholder="First name" />
            </>
          ) : null}
          {formSettings.collect_last_name ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Last name</div>
              <input style={BLOCK_STYLES.input} disabled placeholder="Last name" />
            </>
          ) : null}
          <div style={{ fontSize: 13, marginBottom: 6 }}>Email</div>
          <input style={BLOCK_STYLES.input} disabled placeholder="you@example.com" />
          {formSettings.collect_phone ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Phone</div>
              <input style={BLOCK_STYLES.input} disabled placeholder="Phone" />
            </>
          ) : null}
          {formSettings.collect_company ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Company name</div>
              <input style={BLOCK_STYLES.input} disabled placeholder="Company" />
            </>
          ) : null}
          {formSettings.collect_business_type ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Business type</div>
              <input style={BLOCK_STYLES.input} disabled placeholder="Business type" />
            </>
          ) : null}
          {formSettings.collect_notes ? (
            <>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Note</div>
              <textarea style={{ ...BLOCK_STYLES.input, minHeight: 64, resize: 'vertical' }} disabled placeholder="Note" />
            </>
          ) : null}
          {showGdpr ? (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 12, fontSize: 12, lineHeight: 1.4 }}>
              <input type="checkbox" disabled style={{ marginTop: 2, width: 14, height: 14, flexShrink: 0, padding: 0 }} />
              <span style={{ opacity: 0.9 }}>
                {gdprText}
                {privacyUrl ? (
                  <>
                    {' '}
                    <a href={privacyUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                      Privacy policy
                    </a>
                  </>
                ) : null}
              </span>
            </label>
          ) : null}
          <button type="button" style={{ ...BLOCK_STYLES.button, background: formBtnColor }} disabled>
            {formSettings.button_label || 'Subscribe'}
          </button>
        </div>
      );

    default:
      return null;
  }
}

export default function LandingPagePreview({
  blocks = [],
  styles = {},
  formSettings = {},
  requireGdpr = false,
  workspaceGdprText = '',
  workspacePrivacyUrl = '',
  selectedBlockId = null,
  onSelectBlock,
}) {
  const theme = resolvePageTheme({ styles, formSettings, requireGdpr, workspaceGdprText, workspacePrivacyUrl });

  return (
    <div
      style={{
        ...BLOCK_STYLES.wrap,
        background: theme.bg,
        color: theme.text,
        fontFamily: theme.font,
        minHeight: 420,
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid var(--border, #e5e7eb)',
      }}
    >
      <div style={{ maxWidth: theme.maxWidth, margin: '0 auto', padding: '36px 20px 48px' }}>
        {(blocks || []).map((block) => {
          const selected = selectedBlockId === block.id;
          return (
            <div
              key={block.id}
              style={{
                outline: selected ? `2px solid ${theme.accent}` : '2px solid transparent',
                outlineOffset: 4,
                borderRadius: 8,
                cursor: onSelectBlock ? 'pointer' : 'default',
                marginBottom: 4,
                ...blockInlineStyle(block.css),
              }}
              onClick={() => onSelectBlock?.(block.id)}
              role={onSelectBlock ? 'button' : undefined}
              tabIndex={onSelectBlock ? 0 : undefined}
              onKeyDown={(e) => {
                if (onSelectBlock && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectBlock(block.id);
                }
              }}
            >
              <LandingBlock block={block} theme={theme} formSettings={formSettings} first={blocks.indexOf(block) === 0} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const BLOCK_TYPES = [
  { type: 'header', label: 'Header', group: 'Site', keywords: 'nav menu logo top' },
  { type: 'footer', label: 'Footer', group: 'Site', keywords: 'bottom links social' },
  { type: 'copyright', label: 'Copyright', group: 'Site', keywords: 'legal year rights' },

  { type: 'hero', label: 'Hero', group: 'Content', keywords: 'headline banner' },
  { type: 'text', label: 'Text', group: 'Content', keywords: 'paragraph copy body rich' },
  { type: 'image', label: 'Image', group: 'Content', keywords: 'picture photo' },
  { type: 'button', label: 'Button', group: 'Content', keywords: 'link action' },
  { type: 'video', label: 'Video', group: 'Content', keywords: 'youtube vimeo embed' },
  { type: 'list', label: 'List', group: 'Content', keywords: 'bullets checks points' },

  { type: 'form', label: 'Form', group: 'Convert', keywords: 'signup subscribe email' },
  { type: 'cta', label: 'Call to action', group: 'Convert', keywords: 'cta band banner signup' },
  { type: 'pricing', label: 'Pricing', group: 'Convert', keywords: 'plans price tiers' },
  { type: 'features', label: 'Features', group: 'Convert', keywords: 'benefits grid icons' },

  { type: 'testimonial', label: 'Testimonial', group: 'Proof', keywords: 'quotes reviews people' },
  { type: 'stats', label: 'Stats', group: 'Proof', keywords: 'numbers metrics counters' },
  { type: 'logos', label: 'Logos', group: 'Proof', keywords: 'brands clients trust' },
  { type: 'accordion', label: 'FAQ', group: 'Proof', keywords: 'accordion questions answers' },

  { type: 'swiper', label: 'Swiper', group: 'Media', keywords: 'carousel slider slides' },
  { type: 'gallery', label: 'Gallery', group: 'Media', keywords: 'images grid photos' },

  { type: 'html', label: 'HTML', group: 'Layout', keywords: 'code embed markup import snippet raw custom' },
  { type: 'container', label: 'Container', group: 'Layout', keywords: 'section box columns group' },
  { type: 'popup', label: 'Popup', group: 'Convert', keywords: 'modal dialog lightbox overlay exit intent' },
  { type: 'divider', label: 'Divider', group: 'Layout', keywords: 'line separator rule' },
  { type: 'spacer', label: 'Spacer', group: 'Layout', keywords: 'gap space height' },
];

export const BLOCK_GROUPS = ['Site', 'Content', 'Convert', 'Proof', 'Media', 'Layout'];

export function newBlockId(type) {
  return `${type}-${Math.random().toString(36).slice(2, 9)}`;
}

export function newBlock(type) {
  const id = newBlockId(type);
  switch (type) {
    case 'hero':
      return {
        id,
        type: 'hero',
        headline: 'Your headline',
        subheadline: 'A short supporting sentence.',
        background_image: null,
        align: 'center',
      };
    case 'text':
      return { id, type: 'text', body: 'Add your copy here.' };
    case 'html':
      return { id, type: 'html', html: '', full_width: false };
    case 'image':
      return { id, type: 'image', url: '', alt: '', width: null };
    case 'button':
      return { id, type: 'button', label: 'Learn more', url: 'https://', style: 'primary' };
    case 'form':
      return { id, type: 'form' };
    case 'video':
      return { id, type: 'video', url: '', caption: '' };
    case 'features':
      return {
        id,
        type: 'features',
        heading: 'Why people sign up',
        columns: 2,
        items: [
          { title: 'First benefit', text: 'One sentence on what they get.' },
          { title: 'Second benefit', text: 'Another reason to join.' },
        ],
      };
    case 'testimonial':
      return {
        id,
        type: 'testimonial',
        layout: 'cards',
        card_style: 'wave',
        autoplay: true,
        interval: 6,
        testimonials: [
          { quote: 'This made a real difference for us.', author: 'Customer name', role: 'Role, Company', avatar: '' },
          { quote: 'Set up in minutes and it just works.', author: 'Another customer', role: '', avatar: '' },
        ],
      };
    case 'header':
      return {
        id,
        type: 'header',
        logo_text: 'Your brand',
        logo_image: '',
        links: [{ label: 'About', url: '#about' }, { label: 'Pricing', url: '#pricing' }],
        cta_label: 'Sign up',
        cta_url: '#signup',
        sticky: true,
      };
    case 'swiper':
      return {
        id,
        type: 'swiper',
        autoplay: true,
        interval: 5,
        slide_height: 320,
        slides: [
          { image: '', title: 'First slide', text: 'Add an image and a caption.', url: '' },
          { image: '', title: 'Second slide', text: '', url: '' },
        ],
      };
    case 'list':
      return { id, type: 'list', heading: '', list_style: 'check', entries: ['First point', 'Second point', 'Third point'] };
    case 'divider':
      return { id, type: 'divider' };
    case 'spacer':
      return { id, type: 'spacer', height: 40 };
    case 'footer':
      return {
        id,
        type: 'footer',
        logo_text: 'Your brand',
        logo_image: '',
        description: 'A short line about what you do.',
        theme: 'light',
        footer_columns: [
          { heading: 'Product', links: [{ label: 'Pricing', url: '#pricing' }, { label: 'FAQ', url: '#faq' }] },
          { heading: 'Company', links: [{ label: 'About', url: '#about' }, { label: 'Contact', url: 'mailto:hello@example.com' }] },
        ],
        social: [{ label: 'Instagram', url: '' }, { label: 'LinkedIn', url: '' }],
      };
    case 'copyright':
      return { id, type: 'copyright', text: '© {year} Your brand. All rights reserved.' };
    case 'container':
      return { id, type: 'container', container_width: null, columns: 1, gap: 20, children: [], css: { padding_top: 24, padding_right: 24, padding_bottom: 24, padding_left: 24, border_radius: 12 } };
    case 'popup':
      return {
        id,
        type: 'popup',
        trigger: 'button',
        trigger_label: 'Get the guide',
        title: 'Join the list',
        delay: 3,
        once: true,
        container_width: 520,
        children: [],
      };
    case 'accordion':
      return {
        id,
        type: 'accordion',
        heading: 'Frequently asked questions',
        open_first: true,
        faqs: [
          { q: 'How does it work?', a: 'Explain the answer in a sentence or two.' },
          { q: 'Can I cancel any time?', a: 'Yes, with one click.' },
        ],
      };
    case 'stats':
      return {
        id,
        type: 'stats',
        columns: 3,
        stats: [
          { value: '10k+', label: 'Subscribers' },
          { value: '98%', label: 'Open rate' },
          { value: '24/7', label: 'Support' },
        ],
      };
    case 'logos':
      return { id, type: 'logos', heading: 'Trusted by', grayscale: true, logo_height: 40, gap: 32, logos: [{ image: '', alt: '', url: '' }, { image: '', alt: '', url: '' }] };
    case 'pricing':
      return {
        id,
        type: 'pricing',
        heading: 'Simple pricing',
        columns: 3,
        plans: [
          { name: 'Starter', price: '$0', period: '/mo', description: 'For trying things out.', features: ['One page', 'Email support'], cta_label: 'Get started', cta_url: '#', featured: false },
          { name: 'Pro', price: '$19', period: '/mo', description: 'For growing lists.', features: ['Unlimited pages', 'Automations', 'Priority support'], cta_label: 'Choose Pro', cta_url: '#', featured: true },
          { name: 'Team', price: '$49', period: '/mo', description: 'For whole teams.', features: ['Everything in Pro', 'Shared workspaces'], cta_label: 'Contact us', cta_url: '#', featured: false },
        ],
      };
    case 'cta':
      return { id, type: 'cta', heading: 'Ready to get started?', subheadline: 'Join the list and get the next update.', cta_label: 'Sign up', cta_url: '#', secondary_label: '', secondary_url: '', align: 'center' };
    case 'gallery':
      return { id, type: 'gallery', columns: 3, gap: 12, images: [{ image: '', alt: '' }, { image: '', alt: '' }, { image: '', alt: '' }] };
    default:
      return { id, type: 'text', body: '' };
  }
}
