import React, { useState, useEffect, useRef } from 'react';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { FaPlus, FaEdit, FaTrash, FaPause, FaPlay, FaRegNewspaper, FaPaperPlane, FaChartLine } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import { isDemoMode } from '../utils/authToken';

const STATUS_META = {
  active: { label: 'Active', color: '#22c55e' },
  paused: { label: 'Paused', color: '#6b7280' },
};

const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const guessTimezone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { return 'UTC'; }
};

// Suggest a schedule for "today, ~2 minutes from now" in the given timezone,
// so a freshly created newsletter is ready to fire almost immediately.
const suggestedSchedule = (tz) => {
  const when = new Date(Date.now() + 2 * 60 * 1000);
  const dowMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour12: false,
        weekday: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).formatToParts(when).map((p) => [p.type, p.value])
    );
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return {
      day_of_week: dowMap[parts.weekday] ?? 1,
      day_of_month: Number(parts.day) || 1,
      send_time: `${hour}:${parts.minute}`,
    };
  } catch {
    const hh = String(when.getHours()).padStart(2, '0');
    const mm = String(when.getMinutes()).padStart(2, '0');
    return {
      day_of_week: when.getDay(),
      day_of_month: when.getDate(),
      send_time: `${hh}:${mm}`,
    };
  }
};

const FALLBACK_TIMEZONES = [
  'UTC', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid',
  'Europe/Istanbul', 'Africa/Cairo', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Kolkata',
  'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Tokyo', 'Australia/Sydney',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Sao_Paulo',
];

export const TIMEZONES = (() => {
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const list = Intl.supportedValuesOf('timeZone');
      if (Array.isArray(list) && list.length > 0) {
        return list.includes('UTC') ? list : ['UTC', ...list];
      }
    }
  } catch {}
  return FALLBACK_TIMEZONES;
})();

const scheduleLabel = (n) => {
  if (n.frequency === 'monthly') {
    const dayLabel = n.day_of_month === 0 ? 'Last day' : `Day ${n.day_of_month ?? 1}`;
    return `Monthly · ${dayLabel} · ${n.send_time}`;
  }
  return `Weekly · ${DOW_SHORT[n.day_of_week ?? 1]} · ${n.send_time}`;
};

const relativeWhen = (date) => {
  const now = new Date();
  const diffMs = date - now;
  const diffDays = Math.round(diffMs / 86400000);
  if (diffMs < 0) return 'Now';
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays < 7) return `In ${diffDays} days`;
  if (diffDays < 14) return 'Next week';
  return `In ${Math.round(diffDays / 7)} weeks`;
};

const UpcomingSends = ({ newsletters, workspaceId, navigate }) => {
  const upcoming = newsletters
    .filter(n => n.status === 'active' && n.next_run_at)
    .map(n => ({ ...n, _next: new Date(n.next_run_at) }))
    .sort((a, b) => a._next - b._next);

  if (upcoming.length === 0) return null;

  return (
    <div className="upcoming-sends">
      <div className="upcoming-sends__header">
        <span className="upcoming-sends__title">Upcoming sends</span>
        <span className="upcoming-sends__count">{upcoming.length} scheduled</span>
      </div>
      <div className="upcoming-sends__list">
        {upcoming.map(n => (
          <button
            key={n.id}
            type="button"
            className="upcoming-send-row"
            onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${n.id}/edit`)}
          >
            <span className="upcoming-send-row__dot" />
            <span className="upcoming-send-row__main">
              <span className="upcoming-send-row__name">{n.name}</span>
              <span className="upcoming-send-row__schedule">{scheduleLabel(n)}</span>
            </span>
            <span className="upcoming-send-row__when">
              <span className="upcoming-send-row__date">
                {n._next.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                {', '}
                {n._next.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </span>
              <span className="upcoming-send-row__rel">{relativeWhen(n._next)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

const blankForm = () => {
  const timezone = guessTimezone();
  return {
    name: '',
    subject: '',
    from_name: '',
    from_email: '',
    reply_to: '',
    frequency: 'weekly',
    timezone,
    ...suggestedSchedule(timezone),
  };
};

const SkeletonRows = () => (
  <div className="skeleton-table">
    {[...Array(4)].map((_, i) => (
      <div key={i} className="skeleton-row">
        <div className="skeleton-cell skeleton-cell--xl" />
        <div className="skeleton-cell skeleton-cell--md" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
      </div>
    ))}
  </div>
);

export default function Newsletters() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();
  const [newsletters, setNewsletters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalRows, setTotalRows] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [sendNowTarget, setSendNowTarget] = useState(null);
  const [sendNowBusy, setSendNowBusy] = useState(false);
  const [sendNowError, setSendNowError] = useState(null);
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState(blankForm());
  const [formError, setFormError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [sendingStatus, setSendingStatus] = useState(null);
  const fromEmailManual = useRef(false);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    loadNewsletters();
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

  const loadNewsletters = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/newsletters?per_page=50`,
        { headers: headers() }
      );
      setNewsletters(res.data.data || []);
      setTotalRows(res.data.total || 0);
    } catch {}
    finally { setLoading(false); }
  };

  const openCreateModal = () => {
    fromEmailManual.current = false;
    const name = sendingStatus?.ses_sender_name || '';
    const domain = sendingStatus?.domain;
    setForm({
      ...blankForm(),
      from_name: name,
      from_email: name && domain
        ? suggestedFromEmail(name, domain)
        : (sendingStatus?.ses_sender_email || ''),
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

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const payload = {
        name: form.name,
        subject: form.subject,
        from_name: form.from_name,
        from_email: form.from_email,
        reply_to: form.reply_to || null,
        frequency: form.frequency,
        send_time: form.send_time,
        timezone: form.timezone,
        ...(form.frequency === 'weekly'
          ? { day_of_week: Number(form.day_of_week) }
          : { day_of_month: Number(form.day_of_month) }),
      };
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters`,
        payload,
        { headers: headers() }
      );
      setShowCreate(false);
      setForm(blankForm());
      navigate(`/workspaces/${workspaceId}/newsletters/${res.data.id}/edit`);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to create newsletter');
    } finally { setCreating(false); }
  };

  const togglePause = async (n) => {
    const action = n.status === 'active' ? 'pause' : 'resume';
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${n.id}/${action}`,
        {},
        { headers: headers() }
      );
      loadNewsletters();
    } catch {}
  };

  const confirmSendNow = async () => {
    if (!sendNowTarget) return;
    setSendNowBusy(true);
    setSendNowError(null);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${sendNowTarget.id}/send-now`,
        {},
        { headers: headers() }
      );
      setSendNowTarget(null);
      setToast(`"${sendNowTarget.name}" queued for ${res.data.recipients} recipient(s).`);
      setTimeout(() => setToast(null), 5000);
    } catch (err) {
      setSendNowError(err.response?.data?.message || 'Failed to send newsletter');
    } finally { setSendNowBusy(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${deleteTarget.id}`,
        { headers: headers() }
      );
      setDeleteTarget(null);
      loadNewsletters();
    } catch {}
  };

  const stats = {
    total: totalRows,
    active: newsletters.filter(n => n.status === 'active').length,
    paused: newsletters.filter(n => n.status === 'paused').length,
  };

  return (
    <Layout title="Newsletters">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {totalRows.toLocaleString()} newsletter{totalRows !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!demoMode && (
            <button type="button" className="btn btn--primary btn--sm" onClick={openCreateModal}>
              <FaPlus /> New Newsletter
            </button>
          )}
        </div>
      </div>

      {!demoMode && <SendingDomainBanner status={sendingStatus} />}

      <div className="campaign-stats-row">
        {[
          { label: 'Total', value: stats.total, color: 'var(--text-primary)' },
          { label: 'Active', value: stats.active, color: '#22c55e' },
          { label: 'Paused', value: stats.paused, color: 'var(--text-muted)' },
        ].map(s => (
          <div key={s.label} className="campaign-stat-card">
            <div className="campaign-stat-card__value" style={{ color: s.color }}>{s.value}</div>
            <div className="campaign-stat-card__label">{s.label}</div>
          </div>
        ))}
      </div>

      {!loading && <UpcomingSends newsletters={newsletters} workspaceId={workspaceId} navigate={navigate} />}

      <div className="data-surface">
        {loading ? <SkeletonRows /> : newsletters.length === 0 ? (
          <div className="empty-state">
            <FaRegNewspaper className="empty-state__icon" />
            <h3 className="empty-state__title">No newsletters yet</h3>
            <p className="empty-state__text">Create a recurring newsletter to email your contacts automatically every week or month.</p>
            {!demoMode && (
              <button className="btn btn--primary" onClick={openCreateModal}>
                <FaPlus /> New Newsletter
              </button>
            )}
          </div>
        ) : (
          <table className="camp-table">
            <thead>
              <tr>
                <th>Newsletter</th>
                <th>Status</th>
                <th>Schedule</th>
                <th>Audience</th>
                <th>Next run</th>
                <th>Sent</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {newsletters.map(n => {
                const meta = STATUS_META[n.status] || STATUS_META.paused;
                return (
                  <tr
                    key={n.id}
                    className="camp-row"
                    onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${n.id}/edit`)}
                  >
                    <td className="camp-cell camp-cell--name">
                      <div className="camp-name">
                        {n.name}
                        {n.content_source === 'rss' && (
                          <span className="camp-badge" style={{ marginLeft: 8, fontSize: 11, background: 'rgba(14,165,233,0.12)', color: '#0284c7', border: '1px solid rgba(14,165,233,0.35)' }}>
                            RSS
                          </span>
                        )}
                      </div>
                      <div className="camp-subject">{n.subject}</div>
                    </td>
                    <td className="camp-cell">
                      <span className="camp-badge" style={{ background: meta.color + '22', color: meta.color, border: `1px solid ${meta.color}44` }}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="camp-cell camp-cell--muted">{scheduleLabel(n)}</td>
                    <td className="camp-cell camp-cell--muted">
                      {n.audience_type === 'all'
                        ? 'All contacts'
                        : n.audience_type === 'segment'
                          ? (n.audience_segment?.name || 'Segment')
                          : `${(n.audience_tag_ids || []).length} tag(s)`}
                    </td>
                    <td className="camp-cell camp-cell--muted">
                      {n.status === 'active' && n.next_run_at
                        ? new Date(n.next_run_at).toLocaleString()
                        : '—'}
                    </td>
                    <td className="camp-cell camp-cell--muted">{(n.runs_count || 0).toLocaleString()}</td>
                    <td className="camp-cell" onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                        <button className="row-action row-action--edit" title="Edit" onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${n.id}/edit`)}>
                          <FaEdit />
                        </button>
                        <button
                          className="row-action"
                          style={{ color: '#0ea5e9' }}
                          title="Reports"
                          onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${n.id}/reports`)}
                        >
                          <FaChartLine />
                        </button>
                        {!demoMode && (
                          <>
                            <button
                              className="row-action"
                              style={{ color: n.status === 'active' ? '#f59e0b' : '#22c55e' }}
                              title={n.status === 'active' ? 'Pause' : 'Resume'}
                              onClick={() => togglePause(n)}
                            >
                              {n.status === 'active' ? <FaPause /> : <FaPlay />}
                            </button>
                            <button
                              className="row-action"
                              style={{ color: '#6366f1' }}
                              title="Send now"
                              onClick={() => { setSendNowError(null); setSendNowTarget(n); }}
                            >
                              <FaPaperPlane />
                            </button>
                            <button className="row-action row-action--delete" title="Delete" onClick={() => setDeleteTarget(n)}>
                              <FaTrash />
                            </button>
                          </>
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
          <div className="luxury-modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">New Newsletter</h3>
              <button className="luxury-modal-close" onClick={() => { setShowCreate(false); setFormError(null); }}><FiX /></button>
            </div>
            <form onSubmit={handleCreate} className="luxury-modal-form">
              {formError && <div className="import-error-msg">{formError}</div>}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Newsletter Name *</label>
                <input className="luxury-modal-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Weekly Digest" required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email Subject *</label>
                <input className="luxury-modal-input" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Your weekly roundup 🗞️" required />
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

              <RecurrenceFields form={form} setForm={setForm} />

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

      {deleteTarget && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete Newsletter</h3>
              <button className="luxury-modal-close" onClick={() => setDeleteTarget(null)}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">Delete "<strong>{deleteTarget.name}</strong>"? Future sends will stop. This cannot be undone.</p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="luxury-modal-delete" onClick={confirmDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {sendNowTarget && (
        <div className="luxury-modal-overlay" onClick={() => !sendNowBusy && setSendNowTarget(null)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Send Newsletter Now</h3>
              <button className="luxury-modal-close" onClick={() => setSendNowTarget(null)}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              {sendNowError && <div className="import-error-msg" style={{ marginBottom: 12 }}>{sendNowError}</div>}
              <p className="luxury-modal-text">
                Send "<strong>{sendNowTarget.name}</strong>" to its full audience right now?
                This sends immediately and does not change the recurring schedule.
              </p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => setSendNowTarget(null)} disabled={sendNowBusy}>Cancel</button>
              <button className="luxury-modal-submit" onClick={confirmSendNow} disabled={sendNowBusy}>
                {sendNowBusy ? 'Sending…' : 'Send Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 1000, padding: '12px 18px', borderRadius: 10, background: 'rgba(34,197,94,0.95)', color: '#fff', fontSize: 14, fontWeight: 500, boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
          {toast}
        </div>
      )}
    </Layout>
  );
}

export function RecurrenceFields({ form, setForm }) {
  return (
    <>
      <div className="luxury-modal-field">
        <label className="luxury-modal-label">Frequency *</label>
        <select className="luxury-modal-input" value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value })}>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      {form.frequency === 'weekly' ? (
        <div className="luxury-modal-field">
          <label className="luxury-modal-label">Day of week *</label>
          <select className="luxury-modal-input" value={form.day_of_week} onChange={e => setForm({ ...form, day_of_week: Number(e.target.value) })}>
            {DOW.map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
        </div>
      ) : (
        <div className="luxury-modal-field">
          <label className="luxury-modal-label">Day of month *</label>
          <select className="luxury-modal-input" value={form.day_of_month} onChange={e => setForm({ ...form, day_of_month: Number(e.target.value) })}>
            <option value={0}>Last day of month</option>
            {[...Array(31)].map((_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
            Days 29–31 send on the last day in shorter months.
          </p>
        </div>
      )}
      <div className="luxury-modal-field">
        <label className="luxury-modal-label">Send time *</label>
        <input type="time" className="luxury-modal-input" value={form.send_time} onChange={e => setForm({ ...form, send_time: e.target.value })} required />
      </div>
      <div className="luxury-modal-field">
        <label className="luxury-modal-label">Timezone</label>
        <select className="luxury-modal-input" value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })}>
          {!TIMEZONES.includes(form.timezone) && form.timezone && (
            <option value={form.timezone}>{form.timezone}</option>
          )}
          {TIMEZONES.map(tz => <option key={tz} value={tz}>{tz}</option>)}
        </select>
      </div>
    </>
  );
}
