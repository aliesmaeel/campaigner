import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { FaArrowLeft, FaTrash, FaHistory, FaCopy, FaEdit, FaPause, FaPlay, FaWpforms, FaTag, FaBolt, FaTimes } from 'react-icons/fa';
import { API_BASE as API } from '../../config';
import { defaultSenderFields } from '../../utils/defaultSenderFields';
import { formatDate } from '../../utils/dates';
import Timeline from './Timeline';
import {
  EMPTY_DRIP_PAYLOAD, KIND_DRIP, KIND_WORKFLOW, PATTERNS, describe, dripFromKey, dripToPayload, emptyWorkflowDraft,
  hasDripConfig, validationIssues, withSenderDefaults, workflowToDraft, workflowToPayload,
} from './model';
import './Automations.css';

const PATTERN_ICON = { welcome: <FaWpforms />, nurture: <FaTag />, reengage: <FaBolt /> };
const PATTERN_COLOR = { welcome: '#7c3aed', nurture: '#059669', reengage: '#b45309' };

/**
 * Automations as a table; the builder opens as its own full-width view.
 * Workflows and form drips share the table and the builder — a drip is an API
 * key's submission tags + lifecycle emails and saves to the key (model.js).
 *
 * @param {function} onOpenChange Reports whether the builder is open, so the page header can hide its Create button.
 * @param {object}   createRef    The page's Create button calls createRef.current() to open the chooser.
 */
export default function AutomationsPanel({ workspaceId, auth, demoMode, onOpenChange, createRef }) {
  const [workflows, setWorkflows] = useState([]);
  const [keys, setKeys] = useState([]);
  const [tags, setTags] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [planEmails, setPlanEmails] = useState(null);
  const [sendingStatus, setSendingStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState(null);
  const [snapshot, setSnapshot] = useState('');
  const [chooser, setChooser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activity, setActivity] = useState(null);
  const [newKey, setNewKey] = useState(null);
  const [issues, setIssues] = useState([]);   // from the last failed save; cleared on the next edit

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [wf, ks, tg, cp, st, sd] = await Promise.all([
        axios.get(`${API}/workspaces/${workspaceId}/workflows`, auth()),
        axios.get(`${API}/workspaces/${workspaceId}/api-keys`, auth()),
        axios.get(`${API}/workspaces/${workspaceId}/tags`, auth()),
        axios.get(`${API}/workspaces/${workspaceId}/campaigns`, { ...auth(), params: { per_page: 100 } }),
        axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/stats`, auth()).catch(() => ({ data: {} })),
        axios.get(`${API}/sending-domain`, auth()).catch(() => ({ data: null })),
      ]);
      setWorkflows(wf.data || []);
      setKeys((ks.data || []).filter((k) => k.is_active));
      setTags(tg.data || []);
      const camps = cp.data?.data || cp.data || [];
      setCampaigns((Array.isArray(camps) ? camps : []).filter((c) => !c.is_test));
      setPlanEmails(st.data?.plan_emails || null);
      setSendingStatus(sd.data || null);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load automations');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, auth]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!notice) return undefined; const id = setTimeout(() => setNotice(''), 3000); return () => clearTimeout(id); }, [notice]);
  useEffect(() => { if (createRef) createRef.current = () => setChooser(true); });
  useEffect(() => { if (onOpenChange) onOpenChange(Boolean(draft)); }, [draft, onOpenChange]);

  const rows = useMemo(() => [
    ...workflows.map(workflowToDraft),
    ...keys.map(dripFromKey).filter(hasDripConfig),
  ], [workflows, keys]);

  const dirty = () => draft && JSON.stringify(draft) !== snapshot;
  const confirmDiscard = () => !dirty() || window.confirm('Discard unsaved changes?');

  const openDraft = (item) => {
    const next = withSenderDefaults(item, defaultSenderFields(sendingStatus));
    setDraft(next); setSnapshot(JSON.stringify(next));
    setActivity(null); setNotice(''); setError(''); setChooser(false);
  };
  const backToTable = () => {
    if (!confirmDiscard()) return;
    setDraft(null); setSnapshot(''); setActivity(null); setNotice(''); setError('');
  };

  const startPattern = (pattern) => openDraft(pattern ? pattern.build(defaultSenderFields(sendingStatus)) : emptyWorkflowDraft());

  const createKey = async () => {
    const name = window.prompt('Name for the new API key (e.g. Newsletter signup)');
    if (!name || !name.trim()) return null;
    const r = await axios.post(`${API}/workspaces/${workspaceId}/api-keys`, { name: name.trim() }, auth());
    setNewKey({ name: r.data.key?.name || name.trim(), plain: r.data.plain_key });
    const ks = await axios.get(`${API}/workspaces/${workspaceId}/api-keys`, auth());
    const active = (ks.data || []).filter((k) => k.is_active);
    setKeys(active);
    return active.find((k) => String(k.id) === String(r.data.key?.id)) || null;
  };

  const switchKey = async (id) => {
    try {
      const key = id === '__new' ? await createKey() : keys.find((k) => String(k.id) === String(id));
      if (key) openDraft(dripFromKey(key));
    } catch (e) {
      setError(e.response?.data?.message || 'Could not create the key');
    }
  };

  const startDrip = () => {
    if (keys.length === 0) { switchKey('__new'); return; }
    switchKey((keys.find((k) => !hasDripConfig(dripFromKey(k))) || keys[0]).id);
  };

  const save = async () => {
    if (!draft || demoMode) return;
    const found = validationIssues(draft);
    if (found.length) {
      setIssues(found);
      setError(found[0].message);
      const first = found[0];
      const id = first.kind === 'email' ? `auto-email-${first.index}` : first.kind === 'step' ? `auto-step-${first.index}` : first.kind === 'trigger' ? 'auto-trigger' : null;
      if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setIssues([]);
    setSaving(true); setError(''); setNotice('');
    try {
      let d;
      if (draft.kind === KIND_DRIP) {
        const r = await axios.put(`${API}/workspaces/${workspaceId}/api-keys/${draft.id}`, dripToPayload(draft), auth());
        d = dripFromKey(r.data);
      } else if (draft.id) {
        const r = await axios.put(`${API}/workspaces/${workspaceId}/workflows/${draft.id}`, workflowToPayload(draft), auth());
        d = workflowToDraft(r.data);
      } else {
        const r = await axios.post(`${API}/workspaces/${workspaceId}/workflows`, workflowToPayload(draft), auth());
        d = workflowToDraft(r.data);
      }
      setDraft(d); setSnapshot(JSON.stringify(d));
      setNotice('Saved.');
      await load();
    } catch (e) {
      const errs = e.response?.data?.errors;
      setError(errs ? Object.values(errs).flat().join(' ') : (e.response?.data?.message || 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  // Works from the table row or the builder; workflows only (a drip is live when it has emails).
  const setLive = async (item, live) => {
    if (demoMode) return;
    setSaving(true); setError('');
    try {
      const r = await axios.post(`${API}/workspaces/${workspaceId}/workflows/${item.id}/${live ? 'activate' : 'pause'}`, {}, auth());
      if (draft && String(draft.id) === String(item.id) && draft.kind === KIND_WORKFLOW) {
        const d = workflowToDraft(r.data); setDraft(d); setSnapshot(JSON.stringify(d));
      }
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Could not change status');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    if (demoMode) return;
    try {
      if (item.kind === KIND_DRIP) {
        if (!window.confirm(`Remove the drip on "${item.name}"? The API key itself is kept.`)) return;
        await axios.put(`${API}/workspaces/${workspaceId}/api-keys/${item.id}`, EMPTY_DRIP_PAYLOAD, auth());
      } else {
        if (!window.confirm(`Delete "${item.name}"?`)) return;
        await axios.delete(`${API}/workspaces/${workspaceId}/workflows/${item.id}`, auth());
      }
      if (draft && draft.kind === item.kind && String(draft.id) === String(item.id)) { setDraft(null); setSnapshot(''); }
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Delete failed');
    }
  };

  const showActivity = async () => {
    if (activity) { setActivity(null); return; }
    try {
      const r = await axios.get(`${API}/workspaces/${workspaceId}/workflows/${draft.id}/enrollments`, auth());
      setActivity({ rows: Array.isArray(r.data) ? r.data : [] });
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load activity');
    }
  };

  if (loading) return <p style={{ color: 'var(--text-muted)' }}>Loading automations…</p>;

  const statusPill = (item) => (item.status === 'active'
    ? <span className="auto-pill auto-pill--live">Live</span>
    : <span className="auto-pill auto-pill--off">{item.status === 'paused' ? 'Paused' : 'Draft'}</span>);

  const triggerText = (item) => describe(item, { tags, campaigns }).split(' · ')[0];
  const stepsText = (item) => (item.kind === KIND_DRIP
    ? [item.emails.length ? `${item.emails.length} email${item.emails.length === 1 ? '' : 's'}` : null, item.submission_tag_ids.length ? `${item.submission_tag_ids.length} tag${item.submission_tag_ids.length === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')
    : String(item.steps.filter((s) => s.type !== 'delay').length));

  const canSend = Boolean(sendingStatus?.ses_verified || sendingStatus?.verified);
  const hasEmailSteps = draft && (draft.kind === KIND_DRIP ? draft.emails.length > 0 : draft.steps.some((s) => s.type === 'action' && s.config.action === 'send_email'));

  return (
    <div>
      {error && (
        <div className="auto-toast auto-toast--error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss"><FaTimes /></button>
        </div>
      )}
      {notice && (
        <div className="auto-toast auto-toast--ok" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss"><FaTimes /></button>
        </div>
      )}

      {/* ---------- chooser ---------- */}
      {chooser && (
        <div className="auto-modal" onClick={() => setChooser(false)} role="presentation">
          <div className="auto-modal__card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Create automation">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: 16, margin: 0 }}>Create automation</h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setChooser(false)} aria-label="Close"><FaTimes /></button>
            </div>
            <div className="auto-chooser">
              <button type="button" className="auto-opt" onClick={startDrip}>
                <span className="auto-opt__ic" style={{ background: '#f09e2e' }}><FaWpforms /></span>
                <span><span style={{ fontWeight: 600, display: 'block' }}>Form drip</span><span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Tags plus timed emails for everyone who submits with one API key.</span></span>
              </button>
              {PATTERNS.map((p) => (
                <button type="button" key={p.id} className="auto-opt" onClick={() => startPattern(p)}>
                  <span className="auto-opt__ic" style={{ background: PATTERN_COLOR[p.id] }}>{PATTERN_ICON[p.id]}</span>
                  <span><span style={{ fontWeight: 600, display: 'block' }}>{p.title}</span><span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{p.blurb}</span></span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Each opens in the builder with the steps filled in.</span>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => startPattern(null)}>Start from a blank trigger</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- table ---------- */}
      {!draft && (
        rows.length === 0 ? (
          <div className="camp-card-full" style={{ textAlign: 'center', padding: 40 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>No automations yet</div>
            <p style={{ margin: '0 auto 16px', fontSize: 13, color: 'var(--text-muted)', maxWidth: '32em' }}>Send a welcome series after a signup, nurture a tag, or re-engage people who didn't open a campaign.</p>
            {!demoMode && <button type="button" className="btn btn--primary" onClick={() => setChooser(true)}>Create automation</button>}
          </div>
        ) : (
          <div className="camp-card-full" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="camp-table" style={{ width: '100%', margin: 0 }}>
              <thead>
                <tr><th>Name</th><th>Type</th><th>Trigger</th><th>Steps</th><th>Status</th><th>In progress</th><th>Updated</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={`${item.kind}-${item.id}`} className="camp-row">
                    <td className="camp-cell" style={{ fontWeight: 600 }}>{item.name}</td>
                    <td className="camp-cell">{item.kind === KIND_DRIP ? <span className="auto-pill auto-pill--drip">Form drip</span> : 'Workflow'}</td>
                    <td className="camp-cell">{triggerText(item)}</td>
                    <td className="camp-cell">{stepsText(item)}</td>
                    <td className="camp-cell">{statusPill(item)}</td>
                    <td className="camp-cell">{item.kind === KIND_WORKFLOW ? (item.active_enrollments_count ?? 0) : '—'}</td>
                    <td className="camp-cell" style={{ color: 'var(--text-muted)', fontSize: 13 }}>{formatDate(item.updated_at) || '—'}</td>
                    <td className="camp-cell">
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        {item.kind === KIND_WORKFLOW && !demoMode && (
                          item.status === 'active'
                            ? <button type="button" className="btn btn--secondary btn--sm" onClick={() => setLive(item, false)} title="Pause" aria-label="Pause"><FaPause /></button>
                            : <button type="button" className="btn btn--secondary btn--sm" onClick={() => setLive(item, true)} title="Go live" aria-label="Go live"><FaPlay /></button>
                        )}
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => openDraft(item)}><FaEdit /> Edit</button>
                        {!demoMode && <button type="button" className="btn btn--secondary btn--sm" onClick={() => remove(item)} title={item.kind === KIND_DRIP ? 'Remove drip (keeps the key)' : 'Delete'} aria-label="Delete"><FaTrash /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ---------- builder ---------- */}
      {draft && (
        <>
          <div className="auto-bar">
            <button type="button" className="btn btn--secondary btn--sm" onClick={backToTable}><FaArrowLeft style={{ marginRight: 6 }} /> Automations</button>
            {draft.id && !demoMode && (
              <button type="button" className="btn btn--sm auto-btn-danger" onClick={() => remove(draft)} title={draft.kind === KIND_DRIP ? 'Remove drip (keeps the key)' : 'Delete'}><FaTrash style={{ marginRight: 6 }} /> Delete</button>
            )}
            {!demoMode && <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>}
            {draft.kind === KIND_WORKFLOW && draft.id && (
              <>
                {!demoMode && <button type="button" className={`auto-toggle${draft.status === 'active' ? ' on' : ''}`} onClick={() => setLive(draft, draft.status !== 'active')} disabled={saving} title={draft.status === 'active' ? 'Pause' : 'Go live'} aria-label={draft.status === 'active' ? 'Pause' : 'Go live'} />}
                <button type="button" className="btn btn--secondary btn--sm" onClick={showActivity}><FaHistory /> Activity</button>
              </>
            )}
          </div>
          <div className="auto-bar__title">
            {draft.kind === KIND_WORKFLOW ? (
              <input className="luxury-modal-input" value={draft.name} disabled={demoMode} onChange={(e) => setDraft({ ...draft, name: e.target.value })} style={{ fontWeight: 600, fontSize: 16, maxWidth: 340 }} aria-label="Automation name" />
            ) : (
              <h2 style={{ fontSize: 16, margin: 0 }}>Form drip</h2>
            )}
            {statusPill(draft)}
          </div>

          <div className="auto-builder">
          <div className="camp-card-full" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {draft.kind === KIND_DRIP && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Runs for everything submitted with the API key <strong>{draft.name}</strong>.</div>
            )}
            {draft.kind === KIND_WORKFLOW && (
              <div className="auto-stats">
                <span><b>{draft.active_enrollments_count ?? 0}</b>in progress</span>
                {activity && <span><b>{activity.rows.filter((r) => r.status === 'completed').length}</b>completed (last 50)</span>}
              </div>
            )}
            {draft.kind === KIND_DRIP && planEmails?.limit != null && (
              <div className="auto-stats"><span><b>{planEmails.used} / {planEmails.limit}</b>plan emails used this month</span></div>
            )}
            {newKey && (
              <div className="camp-alert" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span><strong>{newKey.name}</strong> created. Copy the key now — it won't be shown again:</span>
                <code style={{ wordBreak: 'break-all' }}>{newKey.plain}</code>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigator.clipboard.writeText(newKey.plain).catch(() => {})}><FaCopy /> Copy</button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setNewKey(null)}>Dismiss</button>
              </div>
            )}
            {!canSend && hasEmailSteps && (
              <div className="camp-alert camp-alert--error" style={{ margin: 0 }}>Emails will not send until a sending domain is verified under Email setup.</div>
            )}

            <Timeline draft={draft} onChange={(d) => { setDraft(d); if (issues.length) setIssues([]); }} onSwitchKey={switchKey} issues={issues} tags={tags} campaigns={campaigns} apiKeys={keys} workspaceId={workspaceId} auth={auth} readOnly={demoMode} />

            {activity && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Recent activity</h3>
                {activity.rows.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>No one has entered this automation yet.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="camp-table" style={{ width: '100%' }}>
                      <thead><tr><th>Contact</th><th>Status</th><th>Next</th><th>Enrolled</th><th>Last note</th></tr></thead>
                      <tbody>
                        {activity.rows.map((r) => (
                          <tr key={r.id}>
                            <td>{r.contact?.email || '—'}</td><td>{r.status}</td>
                            <td>{r.next_step_type ? `step ${r.next_step_position} (${r.next_step_type})` : '—'}</td>
                            <td>{formatDate(r.enrolled_at)}</td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{r.last_error || ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </>
      )}
    </div>
  );
}
