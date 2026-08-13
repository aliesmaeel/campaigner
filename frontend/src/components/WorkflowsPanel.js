import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { FaPlus, FaTrash, FaProjectDiagram } from 'react-icons/fa';
import { API_BASE as API } from '../config';
import SegmentRuleBuilder, { defaultRules } from './SegmentRuleBuilder';
import TemplatePickerDropdown from './TemplatePickerDropdown';
import { defaultSenderFields } from '../utils/defaultSenderFields';

function emptyStep(type = 'action') {
  if (type === 'delay') {
    return { type: 'delay', config: { delay_days: 1 }, is_active: true };
  }
  if (type === 'condition') {
    return { type: 'condition', config: defaultRules(), is_active: true };
  }
  return {
    type: 'action',
    config: { action: 'send_email', email_template_id: '', subject: 'Hello {{first_name}}' },
    is_active: true,
  };
}

function emptyDraft() {
  return {
    name: 'New workflow',
    trigger_type: 'tag_added',
    trigger_config: { tag_id: '' },
    from_name: '',
    from_email: '',
    reply_to: '',
    steps: [emptyStep('action')],
  };
}

function workflowToDraft(wf) {
  return {
    id: wf.id,
    name: wf.name || '',
    status: wf.status,
    trigger_type: wf.trigger_type,
    trigger_config: {
      tag_id: wf.trigger_config?.tag_id != null ? String(wf.trigger_config.tag_id) : '',
      campaign_id: wf.trigger_config?.campaign_id != null ? String(wf.trigger_config.campaign_id) : '',
      event: wf.trigger_config?.event || 'open',
      form_type: wf.trigger_config?.form_type || '',
    },
    from_name: wf.from_name || '',
    from_email: wf.from_email || '',
    reply_to: wf.reply_to || '',
    steps: (wf.steps || []).map((s) => ({
      type: s.type,
      config: s.config || {},
      is_active: s.is_active !== false,
    })),
  };
}

function draftToPayload(draft) {
  const trigger_config = {};
  if (draft.trigger_type === 'tag_added') {
    trigger_config.tag_id = Number(draft.trigger_config.tag_id);
  } else if (draft.trigger_type === 'campaign_engagement') {
    trigger_config.campaign_id = Number(draft.trigger_config.campaign_id);
    trigger_config.event = draft.trigger_config.event || 'open';
  } else {
    trigger_config.form_type = draft.trigger_config.form_type || null;
  }

  return {
    name: draft.name,
    trigger_type: draft.trigger_type,
    trigger_config,
    from_name: draft.from_name || null,
    from_email: draft.from_email || null,
    reply_to: draft.reply_to || null,
    steps: draft.steps.map((s) => {
      const config = { ...s.config };
      if (s.type === 'action' && config.action === 'send_email') {
        config.email_template_id = Number(config.email_template_id);
      }
      if (s.type === 'action' && (config.action === 'add_tag' || config.action === 'remove_tag')) {
        config.tag_id = Number(config.tag_id);
      }
      if (s.type === 'delay') {
        config.delay_days = Number(config.delay_days || 0);
      }
      return { type: s.type, config, is_active: s.is_active !== false };
    }),
  };
}

function triggerLabel(wf, tags, campaigns) {
  if (wf.trigger_type === 'tag_added') {
    const t = tags.find((x) => x.id === Number(wf.trigger_config?.tag_id));
    return `Tag added: ${t?.name || `#${wf.trigger_config?.tag_id}`}`;
  }
  if (wf.trigger_type === 'campaign_engagement') {
    const c = campaigns.find((x) => x.id === Number(wf.trigger_config?.campaign_id));
    const ev = wf.trigger_config?.event === 'click' ? 'click' : 'open';
    return `${ev} on ${c?.name || `campaign #${wf.trigger_config?.campaign_id}`}`;
  }
  const ft = wf.trigger_config?.form_type;
  return ft ? `Form submission (${ft})` : 'Any form submission';
}

export default function WorkflowsPanel({ workspaceId, auth, demoMode }) {
  const [workflows, setWorkflows] = useState([]);
  const [tags, setTags] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [sendingStatus, setSendingStatus] = useState(null);
  const [activityWorkflowId, setActivityWorkflowId] = useState(null);
  const [enrollments, setEnrollments] = useState([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [wfRes, tagsRes, campRes, sendingRes] = await Promise.all([
        axios.get(`${API}/workspaces/${workspaceId}/workflows`, auth()),
        axios.get(`${API}/workspaces/${workspaceId}/tags`, auth()),
        axios.get(`${API}/workspaces/${workspaceId}/campaigns`, {
          ...auth(),
          params: { per_page: 100 },
        }),
        axios.get(`${API}/sending-domain`, auth()).catch(() => ({ data: null })),
      ]);
      setWorkflows(wfRes.data || []);
      setTags(tagsRes.data || []);
      const camps = campRes.data?.data || campRes.data || [];
      setCampaigns((Array.isArray(camps) ? camps : []).filter((c) => !c.is_test));
      setSendingStatus(sendingRes.data || null);
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.error || 'Failed to load workflows');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, auth]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setSavedMsg('');
    const defaults = defaultSenderFields(sendingStatus);
    setDraft({
      ...emptyDraft(),
      from_name: defaults.from_name,
      from_email: defaults.from_email,
    });
  };

  const openEdit = (wf) => {
    setSavedMsg('');
    setDraft(workflowToDraft(wf));
  };

  const save = async () => {
    if (!draft || demoMode) return;
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const payload = draftToPayload(draft);
      let res;
      if (draft.id) {
        res = await axios.put(`${API}/workspaces/${workspaceId}/workflows/${draft.id}`, payload, auth());
      } else {
        res = await axios.post(`${API}/workspaces/${workspaceId}/workflows`, payload, auth());
      }
      setDraft(workflowToDraft(res.data));
      setSavedMsg('Saved');
      await load();
    } catch (e) {
      const errs = e.response?.data?.errors;
      const msg = errs
        ? Object.values(errs).flat().join(' ')
        : (e.response?.data?.message || 'Save failed');
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const activate = async () => {
    if (!draft?.id || demoMode) return;
    setSaving(true);
    try {
      const res = await axios.post(`${API}/workspaces/${workspaceId}/workflows/${draft.id}/activate`, {}, auth());
      setDraft(workflowToDraft(res.data));
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Activate failed');
    } finally {
      setSaving(false);
    }
  };

  const pause = async () => {
    if (!draft?.id || demoMode) return;
    setSaving(true);
    try {
      const res = await axios.post(`${API}/workspaces/${workspaceId}/workflows/${draft.id}/pause`, {}, auth());
      setDraft(workflowToDraft(res.data));
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Pause failed');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (demoMode || !window.confirm('Delete this workflow?')) return;
    try {
      await axios.delete(`${API}/workspaces/${workspaceId}/workflows/${id}`, auth());
      if (draft?.id === id) setDraft(null);
      if (activityWorkflowId === id) {
        setActivityWorkflowId(null);
        setEnrollments([]);
      }
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Delete failed');
    }
  };

  const loadActivity = async (workflowId) => {
    if (activityWorkflowId === workflowId) {
      setActivityWorkflowId(null);
      setEnrollments([]);
      return;
    }
    setActivityWorkflowId(workflowId);
    setEnrollmentsLoading(true);
    setError('');
    try {
      const res = await axios.get(
        `${API}/workspaces/${workspaceId}/workflows/${workflowId}/enrollments`,
        auth(),
      );
      setEnrollments(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      setEnrollments([]);
      setError(e.response?.data?.message || 'Failed to load workflow activity');
    } finally {
      setEnrollmentsLoading(false);
    }
  };

  const updateStep = (index, patch) => {
    setDraft((d) => {
      const steps = d.steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...d, steps };
    });
  };

  const updateStepConfig = (index, patch) => {
    setDraft((d) => {
      const steps = d.steps.map((s, i) => (
        i === index ? { ...s, config: { ...s.config, ...patch } } : s
      ));
      return { ...d, steps };
    });
  };

  if (loading) {
    return <p style={{ color: 'var(--text-muted)' }}>Loading workflows…</p>;
  }

  return (
    <div className="camp-card-full">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 16, marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaProjectDiagram /> Workflows
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.55, marginTop: 0 }}>
            Behavior automations: when a tag is added, someone opens/clicks a campaign, or a form is submitted,
            run a linear sequence (wait → condition → send email / add or remove tags).
            Form drips under <strong>Automation</strong> stay unchanged.
          </p>
        </div>
        {!draft && (
          <button type="button" className="btn btn--primary btn--sm" onClick={openNew} disabled={demoMode}>
            <FaPlus /> New workflow
          </button>
        )}
      </div>

      {error && <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>}
      {savedMsg && <div className="camp-alert camp-alert--success" style={{ marginBottom: 12 }}>{savedMsg}</div>}

      {!draft && (
        <div style={{ overflowX: 'auto' }}>
          <table className="camp-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Trigger</th>
                <th>Status</th>
                <th>Steps</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {workflows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: 'var(--text-muted)' }}>
                    No workflows yet. Create one to react to tags, clicks, or form submissions.
                  </td>
                </tr>
              )}
              {workflows.map((wf) => (
                <React.Fragment key={wf.id}>
                  <tr>
                    <td>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => openEdit(wf)} style={{ padding: 4 }}>
                        {wf.name}
                      </button>
                    </td>
                    <td style={{ fontSize: 13 }}>{triggerLabel(wf, tags, campaigns)}</td>
                    <td>
                      <span style={{
                        fontSize: 12,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: wf.status === 'active' ? 'rgba(34,197,94,0.15)' : 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                      }}
                      >
                        {wf.status}
                      </span>
                    </td>
                    <td>{(wf.steps || []).length}</td>
                    <td>{wf.active_enrollments_count ?? 0}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => loadActivity(wf.id)}>
                        {activityWorkflowId === wf.id ? 'Hide activity' : 'Activity'}
                      </button>
                      {' '}
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => openEdit(wf)}>Edit</button>
                      {' '}
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => remove(wf.id)} disabled={demoMode}>
                        <FaTrash />
                      </button>
                    </td>
                  </tr>
                  {activityWorkflowId === wf.id && (
                    <tr>
                      <td colSpan={6} style={{ background: 'var(--bg-surface)', padding: 12 }}>
                        {enrollmentsLoading ? (
                          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>Loading activity…</p>
                        ) : enrollments.length === 0 ? (
                          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
                            No enrollments yet for this workflow.
                          </p>
                        ) : (
                          <div style={{ overflowX: 'auto' }}>
                            <table className="camp-table" style={{ width: '100%', margin: 0 }}>
                              <thead>
                                <tr>
                                  <th>Contact</th>
                                  <th>Status</th>
                                  <th>Next step</th>
                                  <th>Last result</th>
                                  <th>Enrolled</th>
                                </tr>
                              </thead>
                              <tbody>
                                {enrollments.map((row) => (
                                  <tr key={row.id}>
                                    <td style={{ fontSize: 13 }}>
                                      {row.contact?.email || '—'}
                                    </td>
                                    <td style={{ fontSize: 13 }}>{row.status}</td>
                                    <td style={{ fontSize: 13 }}>
                                      {row.status === 'active'
                                        ? `#${row.next_step_position}${row.next_step_type ? ` (${row.next_step_type})` : ''}`
                                        : '—'}
                                    </td>
                                    <td style={{ fontSize: 13, color: row.last_error ? '#b45309' : 'var(--text-muted)' }}>
                                      {row.last_error
                                        || row.last_log?.status
                                        || '—'}
                                    </td>
                                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                      {row.enrolled_at ? new Date(row.enrolled_at).toLocaleString() : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {draft && (
        <div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setDraft(null)}>← Back</button>
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={saving || demoMode}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            {draft.id && draft.status !== 'active' && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={activate} disabled={saving || demoMode}>
                Activate
              </button>
            )}
            {draft.id && draft.status === 'active' && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={pause} disabled={saving || demoMode}>
                Pause
              </button>
            )}
            {draft.status && (
              <span style={{
                alignSelf: 'center',
                fontSize: 12,
                fontWeight: 600,
                padding: '4px 10px',
                borderRadius: 999,
                color: draft.status === 'active' ? '#166534' : 'var(--text-muted)',
                background: draft.status === 'active' ? 'rgba(34, 197, 94, 0.18)' : 'var(--bg-surface)',
                border: `1px solid ${draft.status === 'active' ? 'rgba(34, 197, 94, 0.35)' : 'var(--border)'}`,
              }}
              >
                Status: {draft.status}
              </span>
            )}
          </div>

          <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Name</label>
          <input
            className="luxury-modal-input"
            style={{ width: '100%', maxWidth: 420, marginBottom: 16 }}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />

          <h3 style={{ fontSize: 14 }}>Trigger</h3>
          <select
            className="luxury-modal-input"
            style={{ width: '100%', maxWidth: 420, marginBottom: 8 }}
            value={draft.trigger_type}
            onChange={(e) => {
              const trigger_type = e.target.value;
              setDraft({
                ...draft,
                trigger_type,
                trigger_config: {
                  tag_id: '',
                  campaign_id: '',
                  event: 'open',
                  form_type: '',
                },
              });
            }}
          >
            <option value="tag_added">Tag added</option>
            <option value="campaign_engagement">Campaign open / click</option>
            <option value="form_submission">Form submission</option>
          </select>

          {draft.trigger_type === 'tag_added' && (
            <select
              className="luxury-modal-input"
              style={{ width: '100%', maxWidth: 420, marginBottom: 16 }}
              value={draft.trigger_config.tag_id}
              onChange={(e) => setDraft({
                ...draft,
                trigger_config: { ...draft.trigger_config, tag_id: e.target.value },
              })}
            >
              <option value="">Select tag…</option>
              {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}

          {draft.trigger_type === 'campaign_engagement' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <select
                className="luxury-modal-input"
                style={{ minWidth: 220 }}
                value={draft.trigger_config.campaign_id}
                onChange={(e) => setDraft({
                  ...draft,
                  trigger_config: { ...draft.trigger_config, campaign_id: e.target.value },
                })}
              >
                <option value="">Select campaign…</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                className="luxury-modal-input"
                value={draft.trigger_config.event}
                onChange={(e) => setDraft({
                  ...draft,
                  trigger_config: { ...draft.trigger_config, event: e.target.value },
                })}
              >
                <option value="open">Opened</option>
                <option value="click">Clicked</option>
              </select>
            </div>
          )}

          {draft.trigger_type === 'form_submission' && (
            <input
              className="luxury-modal-input"
              style={{ width: '100%', maxWidth: 420, marginBottom: 16 }}
              placeholder="form_type filter (optional, e.g. zapier)"
              value={draft.trigger_config.form_type}
              onChange={(e) => setDraft({
                ...draft,
                trigger_config: { ...draft.trigger_config, form_type: e.target.value },
              })}
            />
          )}

          <h3 style={{ fontSize: 14 }}>From (for send email steps)</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            <input
              className="luxury-modal-input"
              placeholder="From name"
              value={draft.from_name}
              onChange={(e) => setDraft({ ...draft, from_name: e.target.value })}
            />
            <input
              className="luxury-modal-input"
              placeholder="From email"
              value={draft.from_email}
              onChange={(e) => setDraft({ ...draft, from_email: e.target.value })}
            />
            <input
              className="luxury-modal-input"
              placeholder="Reply-to"
              value={draft.reply_to}
              onChange={(e) => setDraft({ ...draft, reply_to: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: 14, margin: 0 }}>Steps</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setDraft({ ...draft, steps: [...draft.steps, emptyStep('delay')] })}>
                + Delay
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setDraft({ ...draft, steps: [...draft.steps, emptyStep('condition')] })}>
                + Condition
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setDraft({ ...draft, steps: [...draft.steps, emptyStep('action')] })}>
                + Action
              </button>
            </div>
          </div>

          {draft.steps.map((step, index) => (
            <div
              key={index}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 12,
                marginTop: 10,
                background: 'var(--bg-surface)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>
                  {index + 1}. {step.type}
                </strong>
                {draft.steps.length > 1 && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, i) => i !== index) })}
                  >
                    <FaTrash />
                  </button>
                )}
              </div>

              {step.type === 'delay' && (
                <label style={{ fontSize: 13 }}>
                  Wait days{' '}
                  <input
                    className="luxury-modal-input"
                    type="number"
                    min={0}
                    max={365}
                    style={{ width: 100 }}
                    value={step.config.delay_days ?? 0}
                    onChange={(e) => updateStepConfig(index, { delay_days: e.target.value })}
                  />
                </label>
              )}

              {step.type === 'condition' && (
                <SegmentRuleBuilder
                  workspaceId={workspaceId}
                  showPreview={false}
                  rules={{
                    match: step.config.match || 'all',
                    conditions: step.config.conditions || defaultRules().conditions,
                  }}
                  onChange={(rules) => updateStep(index, { config: rules })}
                />
              )}

              {step.type === 'action' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <select
                    className="luxury-modal-input"
                    style={{ maxWidth: 280 }}
                    value={step.config.action || 'send_email'}
                    onChange={(e) => {
                      const action = e.target.value;
                      if (action === 'send_email') {
                        updateStep(index, {
                          config: { action, email_template_id: '', subject: 'Hello {{first_name}}' },
                        });
                      } else {
                        updateStep(index, { config: { action, tag_id: '' } });
                      }
                    }}
                  >
                    <option value="send_email">Send email</option>
                    <option value="add_tag">Add tag</option>
                    <option value="remove_tag">Remove tag</option>
                  </select>

                  {step.config.action === 'send_email' && (
                    <>
                      <TemplatePickerDropdown
                        workspaceId={workspaceId}
                        auth={auth}
                        value={step.config.email_template_id || ''}
                        preferSubject
                        onChange={({ email_template_id, subject }) => {
                          setDraft((d) => ({
                            ...d,
                            steps: d.steps.map((s, i) => {
                              if (i !== index) return s;
                              const config = { ...s.config, email_template_id };
                              if (subject && !String(s.config.subject || '').trim()) {
                                config.subject = subject;
                              }
                              return { ...s, config };
                            }),
                          }));
                        }}
                        disabled={demoMode}
                      />
                      <input
                        className="luxury-modal-input"
                        style={{ maxWidth: 420 }}
                        placeholder="Subject"
                        value={step.config.subject || ''}
                        onChange={(e) => updateStepConfig(index, { subject: e.target.value })}
                      />
                    </>
                  )}

                  {(step.config.action === 'add_tag' || step.config.action === 'remove_tag') && (
                    <select
                      className="luxury-modal-input"
                      style={{ maxWidth: 280 }}
                      value={step.config.tag_id || ''}
                      onChange={(e) => updateStepConfig(index, { tag_id: e.target.value })}
                    >
                      <option value="">Select tag…</option>
                      {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
