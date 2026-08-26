import React, { useState, useEffect, useCallback } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaExchangeAlt } from 'react-icons/fa';

export default function AdminContactTransferPanel({ workspaces, auth }) {
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [onDuplicate, setOnDuplicate] = useState('skip');
  const [preserveTags, setPreserveTags] = useState(true);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeTransfer, setActiveTransfer] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const sourceWorkspace = workspaces.find(w => String(w.id) === sourceId);
  const targetWorkspace = workspaces.find(w => String(w.id) === targetId);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const r = await axios.get(`${API}/admin/contact-transfers`, auth());
      setHistory(r.data || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [auth]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!sourceId || !targetId || sourceId === targetId) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    axios.post(`${API}/admin/contact-transfers/preview`, {
      source_workspace_id: Number(sourceId),
      target_workspace_id: Number(targetId),
    }, auth())
      .then(r => { if (!cancelled) setPreview(r.data); })
      .catch(() => { if (!cancelled) setPreview(null); })
      .finally(() => { if (!cancelled) setPreviewLoading(false); });

    return () => { cancelled = true; };
  }, [sourceId, targetId, auth]);

  useEffect(() => {
    if (!activeTransfer || ['completed', 'failed'].includes(activeTransfer.status)) return;

    const interval = setInterval(async () => {
      try {
        const r = await axios.get(`${API}/admin/contact-transfers/${activeTransfer.id}`, auth());
        setActiveTransfer(r.data);
        if (['completed', 'failed'].includes(r.data.status)) {
          loadHistory();
        }
      } catch {
        // ignore poll errors
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [activeTransfer, auth, loadHistory]);

  const startTransfer = async () => {
    setError('');
    if (!sourceId || !targetId) {
      setError('Select both source and target workspaces.');
      return;
    }
    if (sourceId === targetId) {
      setError('Source and target must be different workspaces.');
      return;
    }

    const count = preview?.source_contacts ?? sourceWorkspace?.contacts_count ?? 0;
    if (count === 0) {
      setError('Source workspace has no contacts to transfer.');
      return;
    }

    const sourceName = sourceWorkspace?.name || 'source';
    const targetName = targetWorkspace?.name || 'target';
    const dupNote = preview?.duplicate_emails
      ? ` ${preview.duplicate_emails} email(s) already exist in the target and will be ${onDuplicate === 'merge' ? 'merged' : 'skipped'}.`
      : '';

    if (!window.confirm(
      `Transfer ${count.toLocaleString()} contact(s) from "${sourceName}" to "${targetName}"?${dupNote}\n\nThis runs in the background and may take a few minutes for large lists.`
    )) {
      return;
    }

    setSubmitting(true);
    try {
      const r = await axios.post(`${API}/admin/contact-transfers`, {
        source_workspace_id: Number(sourceId),
        target_workspace_id: Number(targetId),
        transfer_all: true,
        on_duplicate: onDuplicate,
        preserve_tags: preserveTags,
      }, auth());

      setActiveTransfer(r.data);
      loadHistory();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = activeTransfer?.total_contacts
    ? Math.min(100, Math.round((activeTransfer.processed_contacts / activeTransfer.total_contacts) * 100))
    : 0;

  return (
    <div>
      <div className="camp-card" style={{ marginBottom: 20 }}>
        <h3 className="camp-card__title">
          <FaExchangeAlt style={{ marginRight: 8, opacity: 0.8 }} />
          Transfer contacts between workspaces
        </h3>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
          Move contacts from one workspace to another tenant workspace. Tags are recreated in the target workspace by name.
          Large transfers (e.g. 3,000+ contacts) run as a background job with live progress.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 16 }}>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Source workspace</label>
            <select
              className="luxury-modal-input"
              value={sourceId}
              onChange={e => setSourceId(e.target.value)}
            >
              <option value="">Select source…</option>
              {workspaces.map(w => (
                <option key={w.id} value={String(w.id)}>
                  {w.name} ({w.contacts_count?.toLocaleString() ?? 0} contacts) — {w.owner?.email}
                </option>
              ))}
            </select>
          </div>

          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Target workspace (tenant)</label>
            <select
              className="luxury-modal-input"
              value={targetId}
              onChange={e => setTargetId(e.target.value)}
            >
              <option value="">Select target…</option>
              {workspaces
                .filter(w => String(w.id) !== sourceId)
                .map(w => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name} ({w.contacts_count?.toLocaleString() ?? 0} contacts) — {w.owner?.email}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {previewLoading && (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Loading preview…</p>
        )}

        {preview && !previewLoading && (
          <div
            className="data-surface"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 12,
              padding: 16,
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>To transfer</div>
              <div style={{ fontWeight: 700, fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{preview.source_contacts.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Source tags</div>
              <div style={{ fontWeight: 700, fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{preview.source_tags.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Target contacts</div>
              <div style={{ fontWeight: 700, fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{preview.target_contacts.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 }}>Duplicate emails</div>
              <div style={{ fontWeight: 700, fontSize: 18, fontVariantNumeric: 'tabular-nums', color: preview.duplicate_emails > 0 ? '#d97706' : 'inherit' }}>
                {preview.duplicate_emails.toLocaleString()}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 20 }}>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">If email already exists in target</label>
            <select
              className="luxury-modal-input"
              value={onDuplicate}
              onChange={e => setOnDuplicate(e.target.value)}
            >
              <option value="skip">Skip (leave contact in source)</option>
              <option value="merge">Merge into target contact (delete from source)</option>
            </select>
          </div>

          <div className="luxury-modal-field" style={{ display: 'flex', alignItems: 'flex-end' }}>
            <label className="luxury-tag-option" style={{ display: 'inline-flex', marginBottom: 8 }}>
              <input
                type="checkbox"
                checked={preserveTags}
                onChange={e => setPreserveTags(e.target.checked)}
              />
              <span style={{ fontSize: 14 }}>Preserve and remap tags</span>
            </label>
          </div>
        </div>

        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={startTransfer}
          disabled={submitting || !sourceId || !targetId || sourceId === targetId}
        >
          {submitting ? 'Starting…' : 'Transfer all contacts'}
        </button>

        {error && <div className="camp-alert camp-alert--error" style={{ marginTop: 12 }}>{error}</div>}
      </div>

      {activeTransfer && !['completed', 'failed'].includes(activeTransfer.status) && (
        <div className="data-surface" style={{ padding: 20, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <span style={{ fontWeight: 600 }}>Transfer in progress</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {activeTransfer.processed_contacts?.toLocaleString()} / {activeTransfer.total_contacts?.toLocaleString()} ({progressPct}%)
            </span>
          </div>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--glass-border)', borderRadius: 999, height: 10, overflow: 'hidden' }}>
            <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--accent, #2563EB)', transition: 'width 0.3s ease' }} />
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 13, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
            <span>Moved: {activeTransfer.transferred_count ?? 0}</span>
            <span>Merged: {activeTransfer.merged_count ?? 0}</span>
            <span>Skipped: {activeTransfer.skipped_count ?? 0}</span>
            <span>Failed: {activeTransfer.failed_count ?? 0}</span>
          </div>
        </div>
      )}

      {activeTransfer && activeTransfer.status === 'completed' && (
        <div className="camp-alert" style={{ marginBottom: 20, color: '#16a34a' }}>
          Transfer complete — {activeTransfer.transferred_count} moved, {activeTransfer.merged_count} merged,
          {' '}{activeTransfer.skipped_count} skipped, {activeTransfer.failed_count} failed.
        </div>
      )}

      {activeTransfer && activeTransfer.status === 'failed' && (
        <div className="camp-alert camp-alert--error" style={{ marginBottom: 20 }}>
          Transfer failed: {activeTransfer.error_message || 'Unknown error'}
        </div>
      )}

      <div className="data-surface" style={{ overflowX: 'auto' }}>
        <h3 style={{ margin: '0 0 16px', padding: '20px 20px 0', fontFamily: "'Poppins', sans-serif" }}>Recent transfers</h3>
        {historyLoading ? (
          <div style={{ padding: 24 }}>Loading…</div>
        ) : history.length === 0 ? (
          <div style={{ padding: 24, color: 'var(--text-muted)', fontSize: 14 }}>No transfers yet.</div>
        ) : (
          <table className="admin-table admin-table--stack">
            <thead>
              <tr>
                <th>When</th>
                <th>From</th>
                <th>To</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Moved</th>
                <th style={{ textAlign: 'right' }}>Merged</th>
                <th style={{ textAlign: 'right' }}>Skipped</th>
                <th style={{ textAlign: 'right' }}>Failed</th>
              </tr>
            </thead>
            <tbody>
              {history.map(t => (
                <tr key={t.id}>
                  <td data-label="When" style={{ fontSize: 13 }}>
                    {new Date(t.created_at).toLocaleString()}
                  </td>
                  <td data-label="From">
                    <div style={{ fontWeight: 600 }}>{t.source_workspace?.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.source_workspace?.slug}</div>
                  </td>
                  <td data-label="To">
                    <div style={{ fontWeight: 600 }}>{t.target_workspace?.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.target_workspace?.slug}</div>
                  </td>
                  <td data-label="Status">
                    <span className={`role-pill role-pill--${t.status === 'completed' ? 'owner' : t.status === 'failed' ? 'admin' : 'member'}`}>
                      {t.status}
                    </span>
                  </td>
                  <td data-label="Moved" style={{ fontVariantNumeric: 'tabular-nums' }}>{t.transferred_count}</td>
                  <td data-label="Merged" style={{ fontVariantNumeric: 'tabular-nums' }}>{t.merged_count}</td>
                  <td data-label="Skipped" style={{ fontVariantNumeric: 'tabular-nums' }}>{t.skipped_count}</td>
                  <td data-label="Failed" style={{ fontVariantNumeric: 'tabular-nums' }}>{t.failed_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
