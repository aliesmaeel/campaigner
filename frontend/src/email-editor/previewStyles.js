import { MOBILE_PREVIEW_CSS_MARKER, buildMobilePreviewCss } from './mobileStyles';
import { syncEmailStyles } from './emailStyles';

export function enhancePreviewHtml(html, content) {
  if (!html || !content) return html;

  const { content: synced } = syncEmailStyles(content);
  const previewCss = buildMobilePreviewCss(synced);
  if (!previewCss || html.includes(MOBILE_PREVIEW_CSS_MARKER)) {
    return html;
  }

  const styleTag = `<style id="campaigner-mobile-preview-css">${previewCss}</style>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `${styleTag}</head>`);
  }
  return `${styleTag}${html}`;
}
