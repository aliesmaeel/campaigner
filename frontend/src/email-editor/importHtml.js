import { MjmlToJson } from 'easy-email-extensions';
import { htmlToMjml } from './htmlToMjmlBrowser';

/** Escape bare ampersands so DOMParser can read MJML as XML. */
export function sanitizeMjml(mjml) {
  return mjml.replace(/&(?!(#\d+|#x[\da-fA-F]+|[a-zA-Z]+;))/g, '&amp;');
}

export function detectMjml(html) {
  const trimmed = html.trim();
  return /<\s*mjml\b/i.test(trimmed) || /<\s*mj-body\b/i.test(trimmed);
}

export function normalizeImportedHtml(html) {
  const trimmed = (html || '').trim();
  if (!trimmed) return '';

  if (detectMjml(trimmed)) {
    return trimmed;
  }

  const bodyMatch = trimmed.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) {
    return bodyMatch[1].trim();
  }

  return trimmed
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\/?html[^>]*>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .trim();
}

function extractMjmlTitle(mjml) {
  const match = mjml.match(/<mj-title>\s*([\s\S]*?)\s*<\/mj-title>/i);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

function wrapPartialMjml(mjml) {
  const trimmed = mjml.trim();
  if (/<\s*mjml\b/i.test(trimmed)) {
    return trimmed;
  }
  return `<mjml><mj-body>${trimmed}</mj-body></mjml>`;
}

function mjmlToContent(mjml) {
  const wrapped = wrapPartialMjml(sanitizeMjml(mjml));
  const content = MjmlToJson(wrapped);
  if (!content || content.type !== 'page') {
    throw new Error('Conversion produced an invalid design structure.');
  }
  if (!content.children?.length) {
    throw new Error('No editable blocks were found in the imported HTML.');
  }
  return content;
}

/**
 * Convert pasted HTML or MJML into an easy-email template object.
 * @returns {{ subject: string, subTitle: string, content: object }}
 */
export function importHtmlToEasyEmail(html, { subject = '', subTitle = '' } = {}) {
  const normalized = normalizeImportedHtml(html);
  if (!normalized) {
    throw new Error('Please paste HTML or MJML content to import.');
  }

  let content;
  let resolvedSubject = subject;
  let resolvedSubTitle = subTitle;

  if (detectMjml(normalized)) {
    const title = extractMjmlTitle(normalized);
    if (title && !resolvedSubject) resolvedSubject = title;
    content = mjmlToContent(normalized);
  } else {
    let mjml;
    try {
      mjml = htmlToMjml(normalized);
    } catch (err) {
      throw new Error(err?.message || 'Failed to convert HTML to MJML.');
    }
    if (!mjml?.trim()) {
      throw new Error('HTML conversion produced empty output.');
    }
    content = mjmlToContent(mjml);
  }

  return {
    subject: resolvedSubject,
    subTitle: resolvedSubTitle,
    content,
    editor_type: 'easy-email',
  };
}
