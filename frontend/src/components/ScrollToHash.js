import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Scroll to #section after navigating to /#section from another page. */
export default function ScrollToHash() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const id = hash.replace(/^#/, '');
    const scroll = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    // Homepage is lazy-loaded — wait a tick for sections to mount
    const t = window.setTimeout(scroll, 100);
    return () => window.clearTimeout(t);
  }, [pathname, hash]);

  return null;
}
