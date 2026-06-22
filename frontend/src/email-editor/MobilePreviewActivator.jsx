import { useEffect } from 'react';
import { ActiveTabKeys, useActiveTab } from 'easy-email-editor';

function applyMobilePreviewFlag(activeTab) {
  const editor = document.getElementById('easy-email-editor');
  if (!editor) return;

  const isMobile = activeTab === ActiveTabKeys.MOBILE;
  editor.querySelectorAll('iframe').forEach((iframe) => {
    try {
      const doc = iframe.contentDocument;
      if (!doc?.documentElement) return;
      if (isMobile) {
        doc.documentElement.setAttribute('data-campaigner-mobile-preview', 'true');
      } else {
        doc.documentElement.removeAttribute('data-campaigner-mobile-preview');
      }
    } catch {
      // iframe not ready
    }
  });
}

export default function MobilePreviewActivator() {
  const { activeTab } = useActiveTab();

  useEffect(() => {
    applyMobilePreviewFlag(activeTab);

    const editor = document.getElementById('easy-email-editor');
    if (!editor) return undefined;

    const observer = new MutationObserver(() => {
      applyMobilePreviewFlag(activeTab);
    });
    observer.observe(editor, { childList: true, subtree: true });

    const timer = window.setInterval(() => {
      applyMobilePreviewFlag(activeTab);
    }, 400);

    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [activeTab]);

  return null;
}
