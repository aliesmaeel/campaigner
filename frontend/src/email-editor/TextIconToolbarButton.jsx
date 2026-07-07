import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FIXED_CONTAINER_ID } from 'easy-email-editor';
import { TEXT_ICON_CATEGORIES, searchTextIcons } from './emailTextIcons';

function ToolbarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M9 21h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function TextIconToolbarButton({ onInsert }) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState(TEXT_ICON_CATEGORIES[0].id);
  const [search, setSearch] = useState('');
  const [panelStyle, setPanelStyle] = useState(null);
  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const buttonRef = useRef(null);

  const categories = useMemo(() => searchTextIcons(search), [search]);
  const activeCategory = categories.find((c) => c.id === categoryId) || categories[0];

  const updatePanelPosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = 300;
    const left = Math.min(
      Math.max(8, rect.left),
      window.innerWidth - width - 8,
    );
    const top = Math.min(rect.bottom + 8, window.innerHeight - 380);
    setPanelStyle({ left, top, width });
  }, []);

  useEffect(() => {
    if (activeCategory && activeCategory.id !== categoryId) {
      setCategoryId(activeCategory.id);
    }
  }, [activeCategory, categoryId]);

  useEffect(() => {
    if (!open) return undefined;
    updatePanelPosition();
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);

    const onPointerDown = (event) => {
      const root = rootRef.current;
      const panel = panelRef.current;
      if (root?.contains(event.target) || panel?.contains(event.target)) return;
      setOpen(false);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, updatePanelPosition]);

  const handleInsert = useCallback((html) => {
    onInsert(html);
    setOpen(false);
    setSearch('');
  }, [onInsert]);

  const mountNode = typeof document !== 'undefined'
    ? document.getElementById(FIXED_CONTAINER_ID) || document.body
    : null;

  const panel = open && mountNode && activeCategory && panelStyle ? createPortal(
    <div
      ref={panelRef}
      className="text-icon-picker"
      style={panelStyle}
      role="dialog"
      aria-label="Insert icon"
    >
      <div className="text-icon-picker__search-wrap">
        <input
          type="search"
          className="text-icon-picker__search"
          placeholder="Search icons…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
      </div>
      {!search && (
        <div className="text-icon-picker__tabs">
          {TEXT_ICON_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`text-icon-picker__tab${categoryId === category.id ? ' text-icon-picker__tab--active' : ''}`}
              onClick={() => setCategoryId(category.id)}
            >
              {category.label}
            </button>
          ))}
        </div>
      )}
      <div className="text-icon-picker__grid">
        {activeCategory.items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="text-icon-picker__item"
            title={item.label}
            onMouseDown={(event) => {
              event.preventDefault();
              handleInsert(item.html);
            }}
          >
            <span
              className="text-icon-picker__preview"
              dangerouslySetInnerHTML={{ __html: item.preview }}
            />
            <span className="text-icon-picker__label">{item.label}</span>
          </button>
        ))}
      </div>
    </div>,
    mountNode,
  ) : null;

  return (
    <div ref={rootRef} className="text-icon-toolbar">
      <button
        ref={buttonRef}
        type="button"
        className={`easy-email-extensions-emailToolItem${open ? ' easy-email-extensions-emailToolItem-active' : ''}`}
        title="Insert icon"
        aria-label="Insert icon"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next) queueMicrotask(updatePanelPosition);
            return next;
          });
        }}
      >
        <ToolbarIcon />
      </button>
      {panel}
    </div>
  );
}
