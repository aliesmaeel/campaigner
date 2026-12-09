import mjml2html from 'mjml-browser';
import { BlockManager, BasicType, AdvancedType, JsonToMjml } from 'easy-email-core';
import { SITE_URL } from '../constants/site';
import { absolutizeEmailFontUrls, emailFontHeadMarkup } from './emailFonts';
import { createBlankTemplate } from './emailStarters';
import { syncEmailStyles } from './emailStyles';

export const EMAIL_MOBILE_MEDIA_CSS = `
@media only screen and (max-width:600px){
  .mj-column-per-100 { width:100% !important; max-width:100% !important; }
  .mj-column-per-50 { width:100% !important; max-width:100% !important; }
  .mj-outlook-group-fix { width:100% !important; }
}`;

export function isEasyEmailTemplate(data) {
  return Boolean(data?.content?.type === 'page');
}

export function isGrapesJsProject(data) {
  if (!data || typeof data !== 'object') return false;
  return Array.isArray(data.pages)
    || (data.styles !== undefined && data.assets !== undefined)
    || data.editor_type === 'grapesjs';
}

export function parseContentJson(json) {
  if (!json) return null;
  try {
    return typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    return null;
  }
}

export function resolveInitialEditorData({ html, json, subject = '', subTitle = '' }) {
  const parsed = parseContentJson(json);

  if (isEasyEmailTemplate(parsed)) {
    return {
      data: {
        subject: subject || parsed.subject || '',
        subTitle: subTitle || parsed.subTitle || '',
        content: parsed.content,
      },
      legacyMode: false,
    };
  }

  const legacyMode = Boolean(html) && (isGrapesJsProject(parsed) || !parsed);
  const data = createBlankTemplate(subject, subTitle);

  if (legacyMode) {
    return { data, legacyMode: true, legacyHtml: html };
  }

  return { data, legacyMode: false };
}

export function ensureUnsubscribeFooterInHtml(html) {
  if (!html) return html;
  if (
    html.includes('{{unsubscribe_url}}')
    || /<a\b[^>]*>\s*Unsubscribe\s*<\/a>/i.test(html)
  ) {
    return html;
  }
  const footer = (
    '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:16px auto 0;font-family:Arial,sans-serif;">'
    + '<tr><td style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">'
    + '<p style="margin:0;color:#9ca3af;font-size:12px;">You are receiving this email because you subscribed to our list.<br/>'
    + '<a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>'
    + '</td></tr></table>'
  );
  return html + footer;
}

export function ensureUnsubscribeLinksInHtml(html) {
  const placeholder = '{{unsubscribe_url}}';
  let out = html;
  if (!out.includes(placeholder) && !/<a\b[^>]*>\s*Unsubscribe\s*<\/a>/i.test(out)) {
    return out;
  }
  out = out.replace(/<a\b([^>]*)>\s*Unsubscribe\s*<\/a>/gi, (full, attrs) => {
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']*)["']/i);
    if (hrefMatch && hrefMatch[1].trim() && hrefMatch[1].trim() !== '#') {
      return full;
    }
    const cleanAttrs = attrs.replace(/\bhref\s*=\s*["'][^"']*["']/gi, '').trim();
    const prefix = cleanAttrs ? ` ${cleanAttrs}` : '';
    return `<a${prefix} href="${placeholder}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>`;
  });
  return out;
}

function wrapHtmlDocument(bodyHtml, content) {
  const css = EMAIL_MOBILE_MEDIA_CSS.trim();
  const fonts = emailFontHeadMarkup(content?.data?.value?.fonts, SITE_URL);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${fonts}<style>${css}</style></head><body>${bodyHtml}</body></html>`;
}

export function exportEmailFromValues(values) {
  const { content: syncedContent } = syncEmailStyles(values.content);
  const mjmlString = JsonToMjml({
    data: syncedContent,
    mode: 'production',
    context: syncedContent,
    beautify: true,
  });
  const { html: bodyHtml, errors } = mjml2html(mjmlString, { validationLevel: 'soft' });
  if (errors?.length) {
    console.warn('MJML compile warnings', errors);
  }
  const body = absolutizeEmailFontUrls(
    ensureUnsubscribeLinksInHtml(ensureUnsubscribeFooterInHtml(bodyHtml)),
    SITE_URL,
  );
  const template = {
    subject: values.subject || '',
    subTitle: values.subTitle || '',
    content: syncedContent,
    editor_type: 'easy-email',
  };
  return {
    html: wrapHtmlDocument(body, syncedContent),
    json: JSON.stringify(template),
  };
}

export function contentHasUnsubscribe(values) {
  const json = JSON.stringify(values?.content || {});
  return json.includes('{{unsubscribe_url}}');
}

export function appendUnsubscribeSection(content) {
  const next = JSON.parse(JSON.stringify(content));
  const wrapper = next.children?.[0];
  if (!wrapper) return next;

  const footerText = BlockManager.getBlockByType(AdvancedType.TEXT).create({
    data: {
      value: {
        content: '<p style="text-align:center;margin:0;color:#9ca3af;font-size:12px;line-height:1.6;">'
          + 'You are receiving this email because you subscribed to our list.<br/>'
          + '<a href="{{unsubscribe_url}}" target="_blank" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>'
          + '</p>',
      },
    },
    attributes: { padding: '20px 40px', 'background-color': '#f9fafb' },
  });
  const column = BlockManager.getBlockByType(BasicType.COLUMN).create({ children: [footerText] });
  const section = BlockManager.getBlockByType(BasicType.SECTION).create({
    children: [column],
    attributes: { 'background-color': '#f9fafb', padding: '0px' },
  });
  wrapper.children = [...(wrapper.children || []), section];
  return next;
}

export function insertImageIntoContent(content, src, alt = '') {
  const next = JSON.parse(JSON.stringify(content));
  const wrapper = next.children?.[0];
  if (!wrapper) return next;

  const imageBlock = BlockManager.getBlockByType(AdvancedType.IMAGE).create({
    attributes: {
      src,
      alt,
      padding: '10px 25px',
      align: 'center',
    },
  });
  const column = BlockManager.getBlockByType(BasicType.COLUMN).create({ children: [imageBlock] });
  const section = BlockManager.getBlockByType(BasicType.SECTION).create({ children: [column] });
  wrapper.children = [...(wrapper.children || []), section];
  return next;
}
