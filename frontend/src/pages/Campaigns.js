import React, { useState, useEffect, useRef } from 'react';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';
import { defaultSenderFields } from '../utils/defaultSenderFields';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { FaPlus, FaEdit, FaTrash, FaCopy, FaRedo, FaEnvelope, FaChartLine } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import { isDemoMode } from '../utils/authToken';
import { InfoBox } from '../components/adminlte';

const STATUS_META = {
  draft:     { label: 'Draft',     color: '#6b7280' },
  scheduled: { label: 'Scheduled', color: '#f59e0b' },
  sending:   { label: 'Sending',   color: '#3b82f6' },
  sent:      { label: 'Sent',      color: '#22c55e' },
  cancelled: { label: 'Cancelled', color: '#ef4444' },
  failed:    { label: 'Failed',    color: '#dc2626' },
};

const SEND_POLL_MS = 5000;
const LIST_TIMEOUT_MS = 15000;

/** Wall-clock duration from click Send to blast finished. */
function formatTookDuration(sendingStartedAt, sentAt) {
  if (!sendingStartedAt || !sentAt) return null;
  const start = new Date(sendingStartedAt).getTime();
  const end = new Date(sentAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;

  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return `Took ${Math.max(1, seconds)}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `Took ${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return `Took ${hours}h`;
  return `Took ${hours}h ${remMins}m`;
}

const SkeletonRows = () => (
  <div className="skeleton-table">
    {[...Array(5)].map((_, i) => (
      <div key={i} className="skeleton-row">
        <div className="skeleton-cell skeleton-cell--xl" />
        <div className="skeleton-cell skeleton-cell--md" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
      </div>
    ))}
  </div>
);

export default function Campaigns() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalRows, setTotalRows] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState(null);
  const [relaunchTarget, setRelaunchTarget] = useState(null);
  const [relaunching, setRelaunching] = useState(false);
  const [relaunchError, setRelaunchError] = useState(null);
  const [form, setForm] = useState({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });
  const [formError, setFormError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [sendingStatus, setSendingStatus] = useState(null);
  const [contactCount, setContactCount] = useState(null);
  const [stuckCampaignIds, setStuckCampaignIds] = useState(() => new Set());
  const fromEmailManual = useRef(false);
  const loadInFlightRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const sendProgressRef = useRef({}); // id -> { progress, at }

  const openCreateModal = () => {
    const defaults = defaultSenderFields(sendingStatus);
    // Keep saved default email when the user edits From name.
    fromEmailManual.current = defaults.emailIsSavedDefault;
    setForm({
      name: '',
      subject: '',
      from_name: defaults.from_name,
      from_email: defaults.from_email,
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
    hasLoadedOnceRef.current = false;
    loadCampaigns();
    loadSendingStatus();
    loadContactCount();
  }, [workspaceId]);

  const loadSendingStatus = async () => {
    try {
      const res = await axios.get(`${API_BASE}/sending-domain`, { headers: headers() });
      setSendingStatus(res.data);
    } catch {
      setSendingStatus(null);
    }
  };

  const loadContactCount = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/contacts?per_page=1`,
        { headers: headers() },
      );
      setContactCount(res.data.total ?? 0);
    } catch {
      setContactCount(null);
    }
  };

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const loadCampaigns = async ({ quiet = false } = {}) => {
    // Never blank the table while a blast is in progress — only skeleton on first paint.
    const showSkeleton = !quiet && !hasLoadedOnceRef.current;
    if (showSkeleton) setLoading(true);

    const requestId = ++loadInFlightRef.current;
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns?per_page=50`,
        { headers: headers(), timeout: LIST_TIMEOUT_MS }
      );
      // Drop stale responses if a newer request already finished.
      if (requestId !== loadInFlightRef.current) return;

      const rows = res.data.data || [];
      setCampaigns(rows);
      setTotalRows(res.data.total || 0);
      hasLoadedOnceRef.current = true;

      // Detect hung "sending" campaigns (no progress for ~3 minutes).
      const STUCK_MS = 3 * 60 * 1000;
      const now = Date.now();
      const nextStuck = new Set();
      const map = sendProgressRef.current;
      rows.forEach((c) => {
        if (c.status !== 'sending') {
          delete map[c.id];
          return;
        }
        const progress = (Number(c.sent_count) || 0) + (Number(c.failed_count) || 0);
        const prev = map[c.id];
        if (!prev || prev.progress !== progress) {
          map[c.id] = { progress, at: now };
        } else if (now - prev.at >= STUCK_MS) {
          nextStuck.add(c.id);
        }
      });
      setStuckCampaignIds(nextStuck);
    } catch {
      // Timeout/error: leave existing rows if any; still leave loading state.
    } finally {
      if (requestId === loadInFlightRef.current) {
        setLoading(false);
      }
    }
  };

  const hasSendingCampaign = campaigns.some(c => c.status === 'sending');

  useEffect(() => {
    if (!hasSendingCampaign) return undefined;

    const id = setInterval(() => {
      loadCampaigns({ quiet: true });
    }, SEND_POLL_MS);

    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, hasSendingCampaign]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns`,
        form,
        { headers: headers() }
      );
      setShowCreate(false);
      setForm({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });
      navigate(`/workspaces/${workspaceId}/campaigns/${res.data.id}/edit`);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to create campaign');
    } finally { setCreating(false); }
  };

  const handleDuplicate = async (campaign) => {
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaign.id}/duplicate`,
        {},
        { headers: headers() }
      );
      loadCampaigns();
    } catch {}
  };

  const confirmRelaunch = async () => {
    if (!relaunchTarget) return;
    setRelaunching(true);
    setRelaunchError(null);
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${relaunchTarget.id}/relaunch`,
        {},
        { headers: headers() }
      );
      setRelaunchTarget(null);
      loadCampaigns();
    } catch (err) {
      setRelaunchError(err.response?.data?.message || 'Failed to relaunch campaign');
    } finally {
      setRelaunching(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${deleteTarget.id}`,
        { headers: headers() }
      );
      setDeleteTarget(null);
      setSelectedIds([]);
      loadCampaigns();
    } catch {}
  };

  const canDelete = (c) => c.status !== 'sending';

  const deletableOnPage = campaigns.filter(canDelete);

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
        `${API_BASE}/workspaces/${workspaceId}/campaigns/bulk-delete`,
        { headers: headers(), data: { campaign_ids: selectedIds } }
      );
      setShowBulkDelete(false);
      setSelectedIds([]);
      loadCampaigns();
    } catch (err) {
      setBulkDeleteError(err.response?.data?.message || 'Failed to delete campaigns');
    } finally {
      setBulkDeleting(false);
    }
  };

  const selectedCampaigns = campaigns.filter(c => selectedIds.includes(c.id));
  const allPageSelected = deletableOnPage.length > 0
    && deletableOnPage.every(c => selectedIds.includes(c.id));

  const stats = {
    total: totalRows,
    sent: campaigns.filter(c => c.status === 'sent').length,
    draft: campaigns.filter(c => c.status === 'draft').length,
    scheduled: campaigns.filter(c => c.status === 'scheduled').length,
  };

  return (
    <Layout title="Campaigns">
      {/* Toolbar */}
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {totalRows.toLocaleString()} campaign{totalRows !== 1 ? 's' : ''}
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
            <button type="button" className="btn btn--primary btn--sm" data-tour="campaigns-new" onClick={openCreateModal}>
              <FaPlus /> New Campaign
            </button>
          )}
        </div>
      </div>

      {!demoMode && (
        <SendingDomainBanner status={sendingStatus} />
      )}

      <div className="row mb-3">
        <div className="col-lg-3 col-6">
          <InfoBox title={String(stats.total)} text="Total" theme="primary" icon="bi-envelope" />
        </div>
        <div className="col-lg-3 col-6">
          <InfoBox title={String(stats.sent)} text="Sent" theme="success" icon="bi-check-circle" />
        </div>
        <div className="col-lg-3 col-6">
          <InfoBox title={String(stats.scheduled)} text="Scheduled" theme="warning" icon="bi-clock" />
        </div>
        <div className="col-lg-3 col-6">
          <InfoBox title={String(stats.draft)} text="Draft" theme="secondary" icon="bi-file-earmark" />
        </div>
      </div>

      {/* Table */}
      <div className="data-surface">
        {loading ? <SkeletonRows /> : campaigns.length === 0 ? (
          <div className="empty-state">
            <FaEnvelope className="empty-state__icon" />
            <h3 className="empty-state__title">No campaigns yet</h3>
            {!demoMode && sendingStatus && !sendingStatus.verified ? (
              <>
                <p className="empty-state__text">
                  Verify your sending domain before you can send. You can still draft a campaign after setup.
                </p>
                <button className="btn btn--primary" onClick={() => navigate('/email-setup')}>
                  Open Email setup
                </button>
              </>
            ) : !demoMode && contactCount === 0 ? (
              <>
                <p className="empty-state__text">
                  Add contacts first so you have an audience to send to.
                </p>
                <button
                  className="btn btn--primary"
                  onClick={() => navigate(`/workspaces/${workspaceId}/contacts`)}
                >
                  Import contacts
                </button>
              </>
            ) : (
              <>
                <p className="empty-state__text">
                  Create your first email campaign to start reaching your audience.
                </p>
                {!demoMode && (
                  <button className="btn btn--primary" onClick={openCreateModal}>
                    <FaPlus /> New Campaign
                  </button>
                )}
              </>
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
                    aria-label="Select all campaigns on this page"
                  />
                  )}
                </th>
                <th>Campaign</th>
                <th>Status</th>
                <th>Audience</th>
                <th>Sent</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map(c => {
                const meta = STATUS_META[c.status] || STATUS_META.draft;
                const deletable = canDelete(c);
                return (
                  <tr
                    key={c.id}
                    className={`camp-row${selectedIds.includes(c.id) ? ' camp-row--selected' : ''}`}
                    onClick={() => navigate(`/workspaces/${workspaceId}/campaigns/${c.id}/edit`)}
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
                      {c.status === 'failed' && c.failure_reason && (
                        <div className="camp-subject" style={{ color: '#dc2626', marginTop: 4 }} title={c.failure_reason}>
                          {c.failure_reason}
                        </div>
                      )}
                      {c.status === 'sending' && stuckCampaignIds.has(c.id) && (
                        <div className="camp-subject" style={{ color: '#b45309', marginTop: 4 }}>
                          Possibly stuck — no progress for a few minutes
                        </div>
                      )}
                    </td>
                    <td className="camp-cell camp-cell--muted">
                      {c.audience_type === 'all'
                        ? 'All contacts'
                        : c.audience_type === 'segment'
                          ? (c.audience_segment?.name || 'Segment')
                          : `${(c.audience_tag_ids || []).length} tag(s)`}
                    </td>
                    <td className="camp-cell camp-cell--muted">
                      {(c.status === 'sent' || c.status === 'sending' || c.status === 'failed' || (Number(c.sent_count) || 0) > 0) ? (
                        <div className="camp-sent">
                          <div>
                            {((Number(c.sent_count) || 0) + (Number(c.failed_count) || 0)).toLocaleString()}
                            {' / '}
                            {(c.total_recipients || 0).toLocaleString()}
                            {c.status === 'sending' ? ' processed' : ''}
                          </div>
                          {(Number(c.failed_count) || 0) > 0 && (
                            <div className="camp-sent-eta" style={{ color: '#a855f7' }}>
                              {(Number(c.failed_count) || 0).toLocaleString()} failed
                            </div>
                          )}
                          {c.status === 'sent' && (() => {
                            const label = formatTookDuration(c.sending_started_at, c.sent_at);
                            return label ? <div className="camp-sent-eta">{label}</div> : null;
                          })()}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="camp-cell camp-cell--muted">
                      {c.status === 'sent' && c.sent_at
                        ? new Date(c.sent_at).toLocaleDateString()
                        : c.status === 'scheduled' && c.scheduled_at
                        ? new Date(c.scheduled_at).toLocaleDateString()
                        : new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td className="camp-cell" onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                        <button className="row-action row-action--edit" title="Edit" onClick={() => navigate(`/workspaces/${workspaceId}/campaigns/${c.id}/edit`)}>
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
                            onClick={() => navigate(`/workspaces/${workspaceId}/reports/${c.id}`)}
                          >
                            <FaChartLine />
                          </button>
                        )}
                        {!demoMode && c.status === 'sent' && (
                          <button
                            className="row-action"
                            style={{ color: '#38bdf8' }}
                            title="Relaunch"
                            onClick={() => { setRelaunchError(null); setRelaunchTarget(c); }}
                          >
                            <FaRedo />
                          </button>
                        )}
                        {!demoMode && deletable && (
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

      {/* Create Campaign Modal */}
      {showCreate && (
        <div className="luxury-modal-overlay" onClick={() => { setShowCreate(false); setFormError(null); }}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">New Campaign</h3>
              <button className="luxury-modal-close" onClick={() => { setShowCreate(false); setFormError(null); }}><FiX /></button>
            </div>
            <form onSubmit={handleCreate} className="luxury-modal-form">
              {formError && <div className="import-error-msg">{formError}</div>}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Campaign Name *</label>
                <input className="luxury-modal-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. April Newsletter" required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email Subject *</label>
                <input className="luxury-modal-input" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Our latest updates 🎉" required />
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

      {/* Relaunch Confirm */}
      {relaunchTarget && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Relaunch Campaign</h3>
              <button className="luxury-modal-close" onClick={() => { setRelaunchTarget(null); setRelaunchError(null); }}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              {relaunchError && <div className="import-error-msg" style={{ marginBottom: 12 }}>{relaunchError}</div>}
              <p className="luxury-modal-text">
                Resend "<strong>{relaunchTarget.name}</strong>" to the same audience with the same email design?
                A new campaign will be created and queued for sending.
              </p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => { setRelaunchTarget(null); setRelaunchError(null); }}>Cancel</button>
              <button className="luxury-modal-submit" onClick={confirmRelaunch} disabled={relaunching}>
                {relaunching ? 'Relaunching…' : 'Relaunch & Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirm */}
      {showBulkDelete && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete campaigns</h3>
              <button className="luxury-modal-close" onClick={() => { setShowBulkDelete(false); setBulkDeleteError(null); }}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              {bulkDeleteError && <div className="import-error-msg" style={{ marginBottom: 12 }}>{bulkDeleteError}</div>}
              <p className="luxury-modal-text">
                Delete <strong>{selectedIds.length}</strong> campaign{selectedIds.length !== 1 ? 's' : ''}?
                {selectedCampaigns.length > 0 && (
                  <>
                    <br /><br />
                    {selectedCampaigns.slice(0, 5).map(c => c.name).join(', ')}
                    {selectedCampaigns.length > 5 && ` and ${selectedCampaigns.length - 5} more`}
                  </>
                )}
                <br /><br />
                This cannot be undone. Campaigns that are currently sending will be skipped.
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

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete Campaign</h3>
              <button className="luxury-modal-close" onClick={() => setDeleteTarget(null)}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">Delete "<strong>{deleteTarget.name}</strong>"? This cannot be undone.</p>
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
