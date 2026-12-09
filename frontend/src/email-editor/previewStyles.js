import { EMAIL_FONTS_STYLESHEET } from './emailFonts';
import { MOBILE_PREVIEW_CSS_MARKER, buildMobilePreviewCss } from './mobileStyles';
import { syncEmailStyles } from './emailStyles';

const FONT_PREVIEW_MARKER = 'campaigner-email-fonts';

export function enhancePreviewHtml(html, content) {
  if (!html || !content) return html;

  let next = html;
  if (!next.includes(FONT_PREVIEW_MARKER)) {
    const fontLink = `<link id="${FONT_PREVIEW_MARKER}" rel="stylesheet" href="${EMAIL_FONTS_STYLESHEET}">`;
    next = next.includes('</head>')
      ? next.replace('</head>', `${fontLink}</head>`)
      : `${fontLink}${next}`;
  }

  const { content: synced } = syncEmailStyles(content);
  const previewCss = buildMobilePreviewCss(synced);
  if (!previewCss || next.includes(MOBILE_PREVIEW_CSS_MARKER)) {
    return next;
  }

  const styleTag = `<style id="campaigner-mobile-preview-css">${previewCss}</style>`;
  if (next.includes('</head>')) {
    return next.replace('</head>', `${styleTag}</head>`);
  }
  return `${styleTag}${next}`;
}
