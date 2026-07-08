import React, { useState, useEffect, useRef } from 'react';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { FaPlus, FaEdit, FaTrash, FaCopy, FaChartLine, FaVial } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import { isDemoMode } from '../utils/authToken';

const STATUS_META = {
  draft:     { label: 'Draft',     color: '#6b7280' },
  sending:   { label: 'Sending',   color: '#3b82f6' },
  sent:      { label: 'Sent',      color: '#22c55e' },
  cancelled: { label: 'Cancelled', color: '#ef4444' },
};

const SkeletonRows = () => (
  <div className="skeleton-table">
    {[...Array(5)].map((_, i) => (
      <div key={i} className="skeleton-row">
        <div className="skeleton-cell skeleton-cell--xl" />
        <div className="skeleton-cell skeleton-cell--md" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
      </div>
    ))}
  </div>
);

export default function TestEmails() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalRows, setTotalRows] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState(null);
  const [form, setForm] = useState({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });
  const [formError, setFormError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [sendingStatus, setSendingStatus] = useState(null);
  const fromEmailManual = useRef(false);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const openCreateModal = () => {
    fromEmailManual.current = false;
    const name = sendingStatus?.ses_sender_name || '';
    const domain = sendingStatus?.domain;
    setForm({
      name: '',
      subject: '',
      from_name: name,
      from_email: name && domain
        ? suggestedFromEmail(name, domain)
        : (sendingStatus?.ses_sender_email || ''),
      reply_to: '',
    });
    setFormError(null);
    setShowCreate(true);
  };

  const handleFromNameChange = (from_name) => {
    setForm(f => ({
      ...f,
      from_name,
      ...(sendingStatus?.domain && !fromEmailManual.current
        ? { from_email: suggestedFromEmail(from_name, sendingStatus.domain) }
        : {}),
    }));
  };

  const handleFromEmailChange = (from_email) => {
    fromEmailManual.current = true;
    setForm(f => ({ ...f, from_email }));
  };

  useEffect(() => {
    loadItems();
    loadSendingStatus();
  }, [workspaceId]);

  const loadSendingStatus = async () => {
    try {
      const res = await axios.get(`${API_BASE}/sending-domain`, { headers: headers() });
      setSendingStatus(res.data);
    } catch {
      setSendingStatus(null);
    }
  };

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/test-emails?per_page=50`,
        { headers: headers() }
      );
      setItems(res.data.data || []);
      setTotalRows(res.data.total || 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/test-emails`,
        form,
        { headers: headers() }
      );
      setShowCreate(false);
      navigate(`/workspaces/${workspaceId}/test-emails/${res.data.id}/edit`);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to create test email');
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (item) => {
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/test-emails/${item.id}/duplicate`,
        {},
        { headers: headers() }
      );
      loadItems();
    } catch { /* ignore */ }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/test-emails/${deleteTarget.id}`,
        { headers: headers() }
      );
      setDeleteTarget(null);
      setSelectedIds([]);
      loadItems();
    } catch { /* ignore */ }
  };

  const canDelete = (c) => c.status !== 'sending';
  const deletableOnPage = items.filter(canDelete);

  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const pageIds = deletableOnPage.map(c => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...pageIds])]);
    }
  };

  const confirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError(null);
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/test-emails/bulk-delete`,
        { headers: headers(), data: { campaign_ids: selectedIds } }
      );
      setShowBulkDelete(false);
      setSelectedIds([]);
      loadItems();
    } catch (err) {
      setBulkDeleteError(err.response?.data?.message || 'Failed to delete test emails');
    } finally {
      setBulkDeleting(false);
    }
  };

  const selectedItems = items.filter(c => selectedIds.includes(c.id));
  const allPageSelected = deletableOnPage.length > 0
    && deletableOnPage.every(c => selectedIds.includes(c.id));

  const recipientLabel = (c) => {
    const emails = c.audience_emails || [];
    if (emails.length === 0) return 'No recipients';
    if (emails.length === 1) return emails[0];
    return `${emails.length} addresses`;
  };

  return (
    <Layout title="Send test email">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {totalRows.toLocaleString()} test email{totalRows !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!demoMode && selectedIds.length > 0 && (
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => { setBulkDeleteError(null); setShowBulkDelete(true); }}
            >
              <FaTrash /> Delete ({selectedIds.length})
            </button>
          )}
          {!demoMode && (
            <button type="button" className="btn btn--primary btn--sm" onClick={openCreateModal}>
              <FaPlus /> New test email
            </button>
          )}
        </div>
      </div>

      {!demoMode && <SendingDomainBanner status={sendingStatus} />}

      <div className="data-surface">
        {loading ? <SkeletonRows /> : items.length === 0 ? (
          <div className="empty-state">
            <FaVial className="empty-state__icon" />
            <h3 className="empty-state__title">No test emails yet</h3>
            <p className="empty-state__text">
              Send a test to specific addresses and review delivery, opens, and clicks — without affecting campaign reports.
            </p>
            {!demoMode && (
              <button className="btn btn--primary" onClick={openCreateModal}>
                <FaPlus /> New test email
              </button>
            )}
          </div>
        ) : (
          <table className="camp-table">
            <thead>
              <tr>
                <th className="camp-cell--check">
                  {!demoMode && (
                  <input
                    type="checkbox"
                    className="camp-checkbox"
                    checked={allPageSelected}
                    disabled={deletableOnPage.length === 0}
                    onChange={toggleSelectAll}
                    aria-label="Select all test emails on this page"
                  />
                  )}
                </th>
                <th>Test email</th>
                <th>Status</th>
                <th>Recipients</th>
                <th>Sent</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map(c => {
                const meta = STATUS_META[c.status] || STATUS_META.draft;
                const deletable = canDelete(c);
                return (
                  <tr
                    key={c.id}
                    className={`camp-row${selectedIds.includes(c.id) ? ' camp-row--selected' : ''}`}
                    onClick={() => navigate(`/workspaces/${workspaceId}/test-emails/${c.id}/edit`)}
                  >
                    <td className="camp-cell camp-cell--check" onClick={e => e.stopPropagation()}>
                      {!demoMode && (
                      <input
                        type="checkbox"
                        className="camp-checkbox"
                        checked={selectedIds.includes(c.id)}
                        disabled={!deletable}
                        onChange={() => toggleSelect(c.id)}
                        aria-label={`Select ${c.name}`}
                      />
                      )}
                    </td>
                    <td className="camp-cell camp-cell--name">
                      <div className="camp-name">{c.name}</div>
                      <div className="camp-subject">{c.subject}</div>
                    </td>
                    <td className="camp-cell">
                      <span className="camp-badge" style={{ background: meta.color + '22', color: meta.color, border: `1px solid ${meta.color}44` }}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="camp-cell camp-cell--muted">{recipientLabel(c)}</td>
                    <td className="camp-cell camp-cell--muted">
                      {(c.status === 'sent' || c.status === 'sending' || (Number(c.sent_count) || 0) > 0)
                        ? `${(c.sent_count || 0).toLocaleString()} / ${(c.total_recipients || 0).toLocaleString()}`
                        : '—'}
                    </td>
                    <td className="camp-cell camp-cell--muted">
                      {c.status === 'sent' && c.sent_at
                        ? new Date(c.sent_at).toLocaleDateString()
                        : new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td className="camp-cell" onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                        <button className="row-action row-action--edit" title="Edit" onClick={() => navigate(`/workspaces/${workspaceId}/test-emails/${c.id}/edit`)}>
                          <FaEdit />
                        </button>
                        {!demoMode && (
                          <button className="row-action" style={{ color: '#a78bfa' }} title="Duplicate" onClick={() => handleDuplicate(c)}>
                            <FaCopy />
                          </button>
                        )}
                        {(c.status === 'sent' || ((Number(c.sent_count) || 0) > 0)) && (
                          <button
                            className="row-action"
                            style={{ color: '#22c55e' }}
                            title="View report"
                            onClick={() => navigate(`/workspaces/${workspaceId}/test-emails/reports/${c.id}`)}
                          >
                            <FaChartLine />
                          </button>
                        )}
                        {deletable && !demoMode && (
                          <button className="row-action row-action--delete" title="Delete" onClick={() => setDeleteTarget(c)}>
                            <FaTrash />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {showCreate && (
        <div className="luxury-modal-overlay" onClick={() => { setShowCreate(false); setFormError(null); }}>
          <div className="luxury-modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">New test email</h3>
              <button className="luxury-modal-close" onClick={() => { setShowCreate(false); setFormError(null); }}><FiX /></button>
            </div>
            <form onSubmit={handleCreate} className="luxury-modal-form">
              {formError && <div className="import-error-msg">{formError}</div>}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Name *</label>
                <input className="luxury-modal-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Design check" required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email Subject *</label>
                <input className="luxury-modal-input" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Test: welcome email" required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">From Name *</label>
                <input className="luxury-modal-input" value={form.from_name} onChange={e => handleFromNameChange(e.target.value)} placeholder="Your Name" required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">From Email *</label>
                <input
                  type="email"
                  className="luxury-modal-input"
                  value={form.from_email}
                  onChange={e => handleFromEmailChange(e.target.value)}
                  placeholder={sendingStatus?.domain ? `news@${sendingStatus.domain}` : 'you@example.com'}
                  required
                />
                {sendingStatus?.domain && (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                    Must use your sending domain: @{sendingStatus.domain}
                  </p>
                )}
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Reply-To <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <input type="email" className="luxury-modal-input" value={form.reply_to} onChange={e => setForm({ ...form, reply_to: e.target.value })} placeholder="replies@example.com" />
              </div>
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={() => { setShowCreate(false); setFormError(null); }}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={creating}>
                  {creating ? 'Creating…' : 'Create & Design →'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkDelete && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete test emails</h3>
              <button className="luxury-modal-close" onClick={() => { setShowBulkDelete(false); setBulkDeleteError(null); }}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              {bulkDeleteError && <div className="import-error-msg" style={{ marginBottom: 12 }}>{bulkDeleteError}</div>}
              <p className="luxury-modal-text">
                Delete <strong>{selectedIds.length}</strong> test email{selectedIds.length !== 1 ? 's' : ''}?
                {selectedItems.length > 0 && (
                  <>
                    <br /><br />
                    {selectedItems.slice(0, 5).map(c => c.name).join(', ')}
                    {selectedItems.length > 5 && ` and ${selectedItems.length - 5} more`}
                  </>
                )}
                <br /><br />
                This cannot be undone.
              </p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => { setShowBulkDelete(false); setBulkDeleteError(null); }}>Cancel</button>
              <button className="luxury-modal-delete" onClick={confirmBulkDelete} disabled={bulkDeleting}>
                {bulkDeleting ? 'Deleting…' : `Delete ${selectedIds.length}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete test email</h3>
              <button className="luxury-modal-close" onClick={() => setDeleteTarget(null)}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">Delete &quot;<strong>{deleteTarget.name}</strong>&quot;? This cannot be undone.</p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="luxury-modal-delete" onClick={confirmDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
