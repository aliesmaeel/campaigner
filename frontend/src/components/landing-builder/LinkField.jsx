import React, { useEffect, useRef, useState } from 'react';

/**
 * URL input with a picker for the other pages of this site, so navigation
 * between pages is a click instead of a typed path.
 */
export default function LinkField({ value, onChange, sitePages = [], currentPageId, readOnly, placeholder = 'https://… or /page' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const others = sitePages.filter((p) => String(p.id) !== String(currentPageId));

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const match = sitePages.find((p) => value === `/${p.slug}`);

  return (
    <span className="lpb-linkfield" ref={ref}>
      <input
        className="lpb-input"
        placeholder={placeholder}
        disabled={readOnly}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        title={match ? `Links to “${match.name}”` : undefined}
      />
      <button
        type="button"
        className="lpb-linkfield__btn"
        disabled={readOnly || sitePages.length === 0}
        title={sitePages.length ? 'Link to a page in this site' : 'No other pages yet'}
        onClick={() => setOpen((v) => !v)}
        aria-label="Pick a page"
      >
        ▾
      </button>
      {open && (
        <div className="lpb-menu lpb-menu--field" role="menu">
          <div className="lpb-menu__head">Link to a page</div>
          <div className="lpb-menu__scroll">
            {others.length === 0 ? (
              <div className="lpb-menu__empty">This site has no other pages yet.</div>
            ) : others.map((p) => (
              <button
                key={p.id}
                type="button"
                className="lpb-menu__item"
                role="menuitem"
                onClick={() => { onChange(`/${p.slug}`); setOpen(false); }}
              >
                <span className="lpb-menu__check">{value === `/${p.slug}` ? '✓' : ''}</span>
                <span className="lpb-menu__label">{p.name}<small>/{p.slug}</small></span>
              </button>
            ))}
          </div>
          <div className="lpb-menu__sep" />
          <button type="button" className="lpb-menu__item lpb-menu__item--action" role="menuitem" onClick={() => { onChange('#'); setOpen(false); }}>
            <span className="lpb-menu__check">#</span><span className="lpb-menu__label">Anchor on this page</span>
          </button>
        </div>
      )}
    </span>
  );
}
