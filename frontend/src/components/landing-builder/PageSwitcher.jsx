import React, { useEffect, useRef, useState } from 'react';
import { UI_ICONS } from './blockIcons';

/**
 * Toolbar control listing the other pages in this workspace, so a site can be
 * designed without leaving the builder. Also creates and duplicates pages.
 */
export default function PageSwitcher({ pages, currentId, onSwitch, onCreate, onDuplicate, busy, readOnly }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = pages.find((p) => String(p.id) === String(currentId));

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const act = (fn) => { setOpen(false); fn(); };

  return (
    <div className="lpb-switcher" ref={ref}>
      <button
        type="button"
        className="email-editor-toolbar__action lpb-switcher__btn"
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        title="Switch between the pages of this site"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="lpb-switcher__name">{current?.name || 'Page'}</span>
        <span className="lpb-switcher__count">{pages.length}</span>
        {UI_ICONS.chevron}
      </button>

      {open && (
        <div className="lpb-menu" role="menu">
          <div className="lpb-menu__head">Pages in this site</div>
          <div className="lpb-menu__scroll">
            {pages.map((p) => {
              const isCurrent = String(p.id) === String(currentId);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`lpb-menu__item${isCurrent ? ' is-current' : ''}`}
                  onClick={() => (isCurrent ? setOpen(false) : act(() => onSwitch(p)))}
                  role="menuitem"
                >
                  <span className="lpb-menu__check">{isCurrent ? '✓' : ''}</span>
                  <span className="lpb-menu__label">
                    {p.name}
                    <small>/{p.slug}</small>
                  </span>
                  <span className={`lpb-menu__status${p.status === 'published' ? ' is-live' : ''}`}>
                    {p.status === 'published' ? 'Live' : 'Draft'}
                  </span>
                </button>
              );
            })}
          </div>
          {!readOnly && (
            <>
              <div className="lpb-menu__sep" />
              <button type="button" className="lpb-menu__item lpb-menu__item--action" onClick={() => act(onCreate)} role="menuitem">
                <span className="lpb-menu__check">+</span><span className="lpb-menu__label">New page</span>
              </button>
              <button type="button" className="lpb-menu__item lpb-menu__item--action" onClick={() => act(onDuplicate)} role="menuitem">
                <span className="lpb-menu__check">⧉</span><span className="lpb-menu__label">Duplicate this page</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
