import React, { useEffect, useRef, useState } from 'react';
import { FaBuilding, FaCheck, FaChevronDown } from 'react-icons/fa';
import axios from 'axios';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

/**
 * Workspace switcher for pages screens.
 * Custom menu (not a native <select>) so options match the app chrome.
 */
export default function WorkspaceSelect({
  workspaceId,
  onSelect,
  disabled = false,
  className = '',
  style = {},
}) {
  const demoMode = isDemoMode();
  const [workspaces, setWorkspaces] = useState([]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (demoMode) return undefined;
    let cancelled = false;
    axios
      .get(`${API_BASE}/workspaces`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      })
      .then((r) => {
        if (!cancelled) setWorkspaces(Array.isArray(r.data) ? r.data : []);
      })
      .catch(() => {
        if (!cancelled) setWorkspaces([]);
      });
    return () => { cancelled = true; };
  }, [demoMode]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = workspaces.find((w) => String(w.id) === String(workspaceId));
  const canSwitch = !demoMode && workspaces.length > 1 && !disabled;

  if (!current && workspaces.length === 0) return null;

  const pick = (next) => {
    setOpen(false);
    if (!next || String(next.id) === String(workspaceId)) return;
    localStorage.setItem('currentWorkspace', JSON.stringify(next));
    onSelect?.(next);
  };

  return (
    <div
      ref={rootRef}
      className={`ws-switch${open ? ' is-open' : ''}${canSwitch ? '' : ' is-static'}${className ? ` ${className}` : ''}`}
      style={style}
    >
      <button
        type="button"
        className="ws-switch__trigger"
        disabled={!canSwitch}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => canSwitch && setOpen((v) => !v)}
      >
        <span className="ws-switch__avatar" aria-hidden>
          <FaBuilding />
        </span>
        <span className="ws-switch__meta">
          <span className="ws-switch__label">Workspace</span>
          <span className="ws-switch__name">{current?.name || '—'}</span>
        </span>
        {canSwitch && (
          <FaChevronDown className="ws-switch__chevron" aria-hidden />
        )}
      </button>

      {open && canSwitch && (
        <div className="ws-switch__menu" role="listbox" aria-label="Workspaces">
          {workspaces.map((w) => {
            const active = String(w.id) === String(workspaceId);
            return (
              <button
                key={w.id}
                type="button"
                role="option"
                aria-selected={active}
                className={`ws-switch__option${active ? ' is-active' : ''}`}
                onClick={() => pick(w)}
              >
                <span className="ws-switch__option-mark" aria-hidden>
                  {active ? <FaCheck /> : null}
                </span>
                <span className="ws-switch__option-name">{w.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
