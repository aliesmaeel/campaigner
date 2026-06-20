import React, { useState, useMemo, useEffect } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';

const PRESETS = [
  { id: 'bounce', label: 'Bounce', email: 'bounce@simulator.amazonses.com' },
  { id: 'complaint', label: 'Complaint', email: 'complaint@simulator.amazonses.com' },
  { id: 'success', label: 'Success', email: 'success@simulator.amazonses.com' },
];

function buildEmails(baseEmail, keyword, start, count) {
  const base = (baseEmail || '').trim().toLowerCase();
  const kw = (keyword || '').trim();
  if (!base.includes('@') || !kw) return [];

  const at = base.indexOf('@');
  const local = base.slice(0, at);
  const domain = base.slice(at + 1);
  const startNum = Math.max(1, parseInt(start, 10) || 1);
  const n = Math.min(100, Math.max(1, parseInt(count, 10) || 1));

  const emails = [];
  for (let i = 0; i < n; i++) {
    emails.push(`${local}+${kw}${startNum + i}@${domain}`);
  }
  return emails;
}

export default function AdminSimulatorContactsPanel({ users, workspaces, auth }) {
  const [baseEmail, setBaseEmail] = useState('bounce@simulator.amazonses.com');
  const [keyword, setKeyword] = useState('test');
  const [start, setStart] = useState('1');
  const [count, setCount] = useState('4');
  const [userFilter, setUserFilter] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copyMsg, setCopyMsg] = useState('');

  const previewEmails = useMemo(
    () => buildEmails(baseEmail, keyword, start, count),
    [baseEmail, keyword, start, count],
  );

  const visibleWorkspaces = useMemo(() => {
    if (!userFilter) return workspaces;
    const ownerId = Number(userFilter);
    return workspaces.filter(w => (w.owner_id ?? w.owner?.id) === ownerId);
  }, [workspaces, userFilter]);

  useEffect(() => {
    if (!workspaceFilter) return;
    const stillVisible = visibleWorkspaces.some(w => String(w.id) === workspaceFilter);
    if (!stillVisible) setWorkspaceFilter('');
  }, [visibleWorkspaces, workspaceFilter]);

  const isSimulatorDomain = baseEmail.trim().toLowerCase().endsWith('@simulator.amazonses.com');

  const copyAll = () => {
    if (previewEmails.length === 0) return;
    navigator.clipboard?.writeText(previewEmails.join('\n'));
    setCopyMsg('Copied to clipboard.');
    setTimeout(() => setCopyMsg(''), 2000);
  };

  const createContacts = async () => {
    setError('');
    setSuccess('');
    if (!workspaceFilter) {
      setError('Select a workspace.');
      return;
    }
    if (previewEmails.length === 0) {
      setError('No valid emails to create. Check base email and keyword.');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        workspace_id: Number(workspaceFilter),
        base_email: baseEmail.trim(),
        keyword: keyword.trim(),
        start: Number(start),
        count: Number(count),
      };
      if (userFilter) payload.user_id = Number(userFilter);

      const r = await axios.post(`${API}/admin/simulator-contacts`, payload, auth());
      setSuccess(`${r.data.created} contact(s) created, ${r.data.skipped} skipped (duplicates).`);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.errors
        ? Object.values(err.response.data.errors).flat().join(' ')
        : 'Failed to create contacts.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <div className="camp-card" style={{ marginBottom: 20 }}>
        <h3 className="camp-card__title">SES mailbox simulator</h3>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
          Generate plus-addressed simulator emails for safe bounce/complaint testing. These do not affect your SES reputation.
          After creating contacts, send a campaign to them and check Deliverability or the campaign Report tab.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              className={`btn btn--sm ${baseEmail === p.email ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setBaseEmail(p.email)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {!isSimulatorDomain && baseEmail.trim() && (
          <div className="camp-alert camp-alert--error" style={{ marginBottom: 16, fontSize: 13 }}>
            Warning: base email is not @simulator.amazonses.com — sends may affect your reputation.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Base email</label>
            <input
              type="email"
              className="luxury-modal-input"
              value={baseEmail}
              onChange={e => setBaseEmail(e.target.value)}
            />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Keyword</label>
            <input
              type="text"
              className="luxury-modal-input"
              value={keyword}
              onChange={e => setKeyword(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
              placeholder="test"
            />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Start from</label>
            <input
              type="number"
              min={1}
              max={9999}
              className="luxury-modal-input"
              value={start}
              onChange={e => setStart(e.target.value)}
            />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Count</label>
            <input
              type="number"
              min={1}
              max={100}
              className="luxury-modal-input"
              value={count}
              onChange={e => setCount(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
          <select
            className="camp-input"
            style={{ width: 'auto', maxWidth: 220 }}
            value={userFilter}
            onChange={e => setUserFilter(e.target.value)}
            aria-label="Filter by user"
          >
            <option value="">User: All</option>
            {users.map(u => (
              <option key={u.id} value={String(u.id)}>{u.email}</option>
            ))}
          </select>

          <select
            className="camp-input"
            style={{ width: 'auto', maxWidth: 220 }}
            value={workspaceFilter}
            onChange={e => setWorkspaceFilter(e.target.value)}
            aria-label="Target workspace"
          >
            <option value="">Workspace: select…</option>
            {visibleWorkspaces.map(w => (
              <option key={w.id} value={String(w.id)}>{w.name}</option>
            ))}
          </select>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
            Preview ({previewEmails.length})
          </div>
          {previewEmails.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Enter a valid base email and keyword.</p>
          ) : (
            <div
              className="data-surface"
              style={{ padding: 12, maxHeight: 200, overflowY: 'auto', fontFamily: 'monospace', fontSize: 13 }}
            >
              {previewEmails.map(email => (
                <div key={email}>{email}</div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn--secondary btn--sm" onClick={copyAll} disabled={previewEmails.length === 0}>
            Copy all
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={createContacts}
            disabled={creating || !workspaceFilter || previewEmails.length === 0}
          >
            {creating ? 'Creating…' : 'Create contacts'}
          </button>
          {copyMsg && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{copyMsg}</span>}
        </div>

        {error && <div className="camp-alert camp-alert--error" style={{ marginTop: 12 }}>{error}</div>}
        {success && <div className="camp-alert" style={{ marginTop: 12, color: '#16a34a' }}>{success}</div>}
      </div>
    </div>
  );
}
