import { useEffect } from 'react';
import { EMAIL_FONTS_STYLESHEET, EMAIL_WEB_FONTS, primaryFontFamily } from './emailFonts';

const LINK_ID = 'campaigner-email-fonts';
const WEB_FONT_NAMES = new Set(EMAIL_WEB_FONTS.map((font) => font.name.toLowerCase()));

function injectFontStylesheet(doc) {
  if (!doc?.head || doc.getElementById(LINK_ID)) return;
  const link = doc.createElement('link');
  link.id = LINK_ID;
  link.rel = 'stylesheet';
  link.href = EMAIL_FONTS_STYLESHEET;
  doc.head.appendChild(link);
}

function warmUsedFonts(doc) {
  if (!doc?.fonts || !doc.body) return;
  doc.querySelectorAll('[style*="font-family"]').forEach((el) => {
    const name = primaryFontFamily(el.style.fontFamily);
    if (!WEB_FONT_NAMES.has(name)) return;
    const font = EMAIL_WEB_FONTS.find((item) => item.name.toLowerCase() === name);
    const family = `'${font.name}'`;
    if (!doc.fonts.check(`16px ${family}`)) {
      doc.fonts.load(`16px ${family}`).catch(() => {});
      doc.fonts.load(`700 16px ${family}`).catch(() => {});
    }
  });
}

function injectEverywhere() {
  injectFontStylesheet(document);
  warmUsedFonts(document);
  document.querySelectorAll('iframe').forEach((iframe) => {
    try {
      injectFontStylesheet(iframe.contentDocument);
      warmUsedFonts(iframe.contentDocument);
    } catch {
      // Cross-origin iframe.
    }
  });
}

/** Load the self-hosted families in the editor UI and in preview iframes. */
export default function EmailFontLoader() {
  useEffect(() => {
    injectEverywhere();

    const observer = new MutationObserver(injectEverywhere);
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = window.setInterval(injectEverywhere, 500);

    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
