import { newBlock, videoEmbedUrl } from '../LandingPagePreview';
import { inspectHtml, safeAssetUrl } from '../htmlBlock';

/**
 * Turns a pasted page into builder blocks.
 *
 * The mapping is deliberately conservative: a section is only turned into a
 * real block (hero, text, image, …) when its shape is unmistakable. Everything
 * else becomes an HTML block, which keeps the original markup and its styles
 * intact. That way an import never silently loses part of the page.
 */

/** The page's own validation caps a page at 100 blocks. */
export const MAX_BLOCKS = 100;

/** True when the source is MJML rather than plain HTML. */
export function looksLikeMjml(source) {
  return /<mjml[\s>]/i.test(String(source || ''));
}

/**
 * Compile MJML to HTML. The compiler is a large dependency the email editor
 * already carries, so it is only pulled in when an author actually pastes MJML.
 *
 * @returns {Promise<{html: string, warnings: string[]}>}
 */
export async function compileMjml(source) {
  const { default: mjml2html } = await import('mjml-browser');
  const { html, errors } = mjml2html(String(source || ''), { validationLevel: 'soft' });
  if (!html || !html.trim()) throw new Error('MJML compiled to an empty document.');
  return {
    html,
    warnings: (errors || []).map((e) => e.formattedMessage || e.message).filter(Boolean),
  };
}

/** Wrappers worth stepping into when the whole page is inside one of them. */
const TRANSPARENT_WRAPPERS = ['div', 'main', 'section', 'article', 'body', 'center'];

/** Tags that carry no content of their own. */
const IGNORED_TAGS = new Set(['script', 'noscript', 'template', 'link', 'meta', 'base', 'title', 'br', 'style']);

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const TEXTISH = new Set(['p', 'span', 'em', 'strong', 'b', 'i', 'u', 's', 'small', 'a', 'br', 'blockquote', ...HEADINGS]);

const tagOf = (el) => (el && el.tagName ? el.tagName.toLowerCase() : '');
const textOf = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/** Element children that would render something. */
function meaningfulChildren(el) {
  return Array.from(el.children).filter((child) => {
    const tag = tagOf(child);
    if (IGNORED_TAGS.has(tag)) return false;
    if (tag === 'img' || tag === 'iframe' || tag === 'video' || tag === 'svg' || tag === 'hr' || tag === 'input') return true;
    return textOf(child) !== '' || child.children.length > 0;
  });
}

/** True when the element's only text lives inside its single child element. */
function soleChild(el) {
  const kids = meaningfulChildren(el);
  if (kids.length !== 1) return null;
  return textOf(el) === textOf(kids[0]) ? kids[0] : null;
}

/** Follow single-child wrappers down to the element that actually holds the content. */
function unwrap(el, depth = 4) {
  let node = el;
  for (let i = 0; i < depth; i += 1) {
    const only = soleChild(node);
    if (!only || !TRANSPARENT_WRAPPERS.includes(tagOf(only))) break;
    node = only;
  }
  return node;
}

const looksLikeButton = (el) => tagOf(el) === 'a'
  && (/(^|[\s-])(btn|button|cta)([\s-]|$)/i.test(el.getAttribute('class') || '') || el.getAttribute('role') === 'button');

/** The element if it is an image (or a wrapper holding nothing but one). */
function asImage(el) {
  const node = tagOf(el) === 'img' ? el : soleChild(el);
  return node && tagOf(node) === 'img' && textOf(el) === '' ? node : null;
}

/** The element if it is a video embed we can rebuild as a video block. */
function asVideo(el) {
  const node = tagOf(el) === 'iframe' ? el : soleChild(el);
  if (!node || tagOf(node) !== 'iframe') return null;
  return videoEmbedUrl(node.getAttribute('src') || '') ? node : null;
}

/** Every descendant tag, for deciding whether a section is "just text". */
function onlyTextish(el) {
  return Array.from(el.querySelectorAll('*')).every((child) => TEXTISH.has(tagOf(child)));
}

/** Headings a rich text block cannot keep, and what they become instead. */
const HEADING_SWAPS = { h1: 'h2', h5: 'h4', h6: 'h4' };

/** Markup reduced to what a rich text block keeps: structure and links, no attributes. */
function richBodyFrom(markup) {
  const host = document.createElement('div');
  host.innerHTML = markup;
  host.querySelectorAll('script,style,link,meta').forEach((n) => n.remove());
  Object.entries(HEADING_SWAPS).forEach(([from, to]) => {
    host.querySelectorAll(from).forEach((n) => {
      const swapped = document.createElement(to);
      swapped.innerHTML = n.innerHTML;
      n.replaceWith(swapped);
    });
  });
  host.querySelectorAll('*').forEach((n) => {
    Array.from(n.attributes).forEach((a) => {
      if (a.name.toLowerCase() !== 'href') n.removeAttribute(a.name);
    });
  });
  return host.innerHTML.replace(/\s+/g, ' ').trim().slice(0, 20000);
}

const block = (type, fields) => ({ ...newBlock(type), ...fields });

/** Turn one top-level element into a block, falling back to raw HTML. */
function convert(el) {
  const node = unwrap(el);
  const tag = tagOf(node);

  if (tag === 'hr') return block('divider', {});

  const img = asImage(node);
  if (img) {
    const src = safeAssetUrl(img.getAttribute('src') || '');
    if (src) return block('image', { url: src, alt: img.getAttribute('alt') || '' });
  }

  const video = asVideo(node);
  if (video) return block('video', { url: video.getAttribute('src'), caption: video.getAttribute('title') || '' });

  const only = soleChild(node);
  const button = looksLikeButton(node) ? node : (only && looksLikeButton(only) ? only : null);
  if (button && textOf(button)) {
    const url = safeAssetUrl(button.getAttribute('href') || '') || '#';
    return block('button', { label: textOf(button).slice(0, 200), url, style: 'primary' });
  }

  if (tag === 'ul' || tag === 'ol') {
    const entries = Array.from(node.querySelectorAll(':scope > li'))
      .map((li) => textOf(li).slice(0, 300))
      .filter(Boolean)
      .slice(0, 20);
    if (entries.length) return block('list', { entries, list_style: tag === 'ol' ? 'number' : 'bullet', heading: '' });
  }

  // A headline with supporting copy and nothing else is a hero.
  const h1 = node.querySelector('h1');
  if (h1 && onlyTextish(node) && textOf(h1)) {
    const paragraphs = Array.from(node.querySelectorAll('p')).map(textOf).filter(Boolean);
    return block('hero', {
      headline: textOf(h1).slice(0, 500),
      subheadline: paragraphs.join(' ').slice(0, 2000),
      background_image: null,
      align: 'center',
    });
  }

  const keepsOwnTag = HEADINGS.has(tag) || tag === 'p' || tag === 'blockquote';
  if (keepsOwnTag || (onlyTextish(node) && textOf(node))) {
    const body = richBodyFrom(keepsOwnTag ? node.outerHTML : node.innerHTML);
    if (body) return block('text', { format: 'rich', body });
  }

  return block('html', { html: node.outerHTML, full_width: true });
}

/**
 * Convert a pasted page into blocks.
 *
 * @param {string} source raw HTML — a whole document or a fragment
 * @returns {{blocks: object[], counts: Record<string, number>, notes: string[]}}
 */
export function htmlToBlocks(source) {
  const raw = String(source || '').trim();
  if (!raw) return { blocks: [], counts: {}, notes: [] };

  const doc = new DOMParser().parseFromString(raw, 'text/html');
  const report = inspectHtml(raw);
  const notes = [];

  // The page's own stylesheet leads the import so later blocks are styled by it.
  const styles = Array.from(doc.querySelectorAll('style')).map((s) => s.outerHTML).join('\n');
  const blocks = [];
  if (styles.trim()) {
    blocks.push(block('html', { html: styles, full_width: false }));
    notes.push('The page stylesheet is kept in a first HTML block, scoped so it only styles the imported markup.');
  }

  const rootCandidate = doc.body || doc.documentElement;
  const root = unwrap(rootCandidate, 3);
  const children = meaningfulChildren(root);
  if (children.length === 0 && textOf(root)) children.push(root);

  children.forEach((child) => blocks.push(convert(child)));

  // Anything past the page limit is folded into one trailing HTML block.
  if (blocks.length > MAX_BLOCKS) {
    const tail = blocks.splice(MAX_BLOCKS - 1);
    const merged = tail.map((b) => (b.type === 'html' ? b.html : '')).filter(Boolean).join('\n');
    blocks.push(block('html', { html: merged, full_width: true }));
    notes.push(`The page had more than ${MAX_BLOCKS} sections; the last ${tail.length} were merged into one HTML block.`);
  }

  if (report.scripts) notes.push(`${report.scripts} script tag${report.scripts > 1 ? 's were' : ' was'} dropped — pages cannot run scripts.`);
  if (report.stylesheets.length) {
    notes.push(`${report.stylesheets.length} linked stylesheet${report.stylesheets.length > 1 ? 's were' : ' was'} ignored (${report.stylesheets.slice(0, 2).join(', ')}${report.stylesheets.length > 2 ? ', …' : ''}). Paste that CSS into a <style> tag to keep the design.`);
  }
  if (report.handlers) notes.push(`${report.handlers} inline event handler${report.handlers > 1 ? 's were' : ' was'} removed.`);

  const counts = blocks.reduce((acc, b) => ({ ...acc, [b.type]: (acc[b.type] || 0) + 1 }), {});

  return { blocks, counts, notes };
}
