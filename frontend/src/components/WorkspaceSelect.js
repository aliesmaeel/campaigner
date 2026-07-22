import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

/**
 * Compact workspace switcher for pages screens.
 * Calls onSelect(workspace) after updating localStorage currentWorkspace.
 */
export default function WorkspaceSelect({
  workspaceId,
  onSelect,
  disabled = false,
  style = {},
}) {
  const demoMode = isDemoMode();
  const [workspaces, setWorkspaces] = useState([]);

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

  if (demoMode || workspaces.length <= 1) {
    const current = workspaces.find((w) => String(w.id) === String(workspaceId));
    if (!current && workspaces.length === 0) return null;
    return (
      <div style={{ fontSize: 13, color: 'var(--text-muted)', ...style }}>
        Workspace: <strong style={{ color: 'var(--text-primary)' }}>{current?.name || '—'}</strong>
      </div>
    );
  }

  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, ...style }}>
      <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Workspace</span>
      <select
        className="form-input"
        style={{ minWidth: 180, maxWidth: 280, padding: '8px 10px', margin: 0 }}
        value={workspaceId || ''}
        disabled={disabled}
        onChange={(e) => {
          const next = workspaces.find((w) => String(w.id) === String(e.target.value));
          if (!next || String(next.id) === String(workspaceId)) return;
          localStorage.setItem('currentWorkspace', JSON.stringify(next));
          onSelect?.(next);
        }}
      >
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>{w.name}</option>
        ))}
      </select>
    </label>
  );
}
