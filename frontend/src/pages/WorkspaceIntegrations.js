import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { API_BASE as API } from '../config';
import { useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import { FaShieldAlt, FaEnvelope, FaProjectDiagram, FaTrash, FaPlus } from 'react-icons/fa';
import WorkflowsPanel from '../components/WorkflowsPanel';
import TemplatePickerDropdown from '../components/TemplatePickerDropdown';
import IntegrationsConnectPanel, { resolveConnectNav } from '../components/IntegrationsConnectPanel';

const ALL_TABS = {
  workflows: { id: 'workflows', label: 'Workflows', icon: FaProjectDiagram },
  automation: { id: 'automation', label: 'Form drips', icon: FaEnvelope },
  gdpr: { id: 'gdpr', label: 'GDPR', icon: FaShieldAlt },
};

const SECTIONS = {
  connect: {
    id: 'connect',
    title: 'Integrations',
    description: 'Choose how contacts arrive — website form or Zapier / API — then follow a short setup.',
    tabIds: [],
    defaultTab: null,
  },
  automate: {
    id: 'automate',
    title: 'Automations',
    description: 'Run workflows from tags, clicks, and form submits — or classic drip emails after a form/Zapier signup.',
    tabIds: ['workflows', 'automation'],
    defaultTab: 'workflows',
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy & GDPR',
    description: 'Consent, retention policies, and data subject requests for this workspace.',
    tabIds: ['gdpr'],
    defaultTab: 'gdpr',
  },
};

function resolveSectionAndTab(searchParams) {
  const rawSection = searchParams.get('section');
  const rawTab = searchParams.get('tab');
  const { connectPath } = resolveConnectNav(searchParams);

  // Legacy bookmarks: tab alone without section
  if (!rawSection && rawTab) {
    if (rawTab === 'workflows' || rawTab === 'automation') {
      return { sectionId: 'automate', tabId: rawTab };
    }
    if (rawTab === 'gdpr') {
      return { sectionId: 'privacy', tabId: 'gdpr' };
    }
    // Connect legacy tabs (keys, mapping, embed, zapier, limits)
    return { sectionId: 'connect', tabId: null };
  }

  // path= implies connect even without section=
  if (!rawSection && connectPath) {
    return { sectionId: 'connect', tabId: null };
  }

  const sectionId = SECTIONS[rawSection] ? rawSection : 'connect';
  const section = SECTIONS[sectionId];
  if (sectionId === 'connect') {
    return { sectionId: 'connect', tabId: null };
  }
  const tabId = section.tabIds.includes(rawTab) ? rawTab : section.defaultTab;
  return { sectionId, tabId };
}

const DEFAULT_CONSENT = 'I agree to receive marketing emails and understand I can unsubscribe at any time.';

function privacyPolicyUrlError(url) {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Privacy policy URL must start with http:// or https://';
    }
  } catch {
    return 'Enter a valid privacy policy URL (e.g. https://example.com/privacy)';
  }
  return '';
}

function emptyLifecycleStep(position = 1) {
  return {
    name: position === 1 ? 'Welcome email' : `Follow-up ${position}`,
    delay_days: position === 1 ? 0 : 3,
    email_template_id: '',
    subject: position === 1 ? 'Welcome!' : 'Following up',
    is_active: true,
  };
}

function lifecycleStepsFromKey(key) {
  const steps = key?.lifecycle_steps || key?.lifecycleSteps || [];
  if (!steps.length) return [];
  return steps.map((s) => ({
    name: s.name || '',
    delay_days: s.delay_days ?? 0,
    email_template_id: s.email_template_id ? String(s.email_template_id) : '',
    subject: s.subject || '',
    is_active: s.is_active !== false,
  }));
}

export default function WorkspaceIntegrations() {
  const { workspaceId } = useParams();
  const demoMode = isDemoMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const { sectionId, tabId: tab } = useMemo(
    () => resolveSectionAndTab(searchParams),
    [searchParams],
  );
  const section = SECTIONS[sectionId];
  const sectionTabs = section.tabIds.map((id) => ALL_TABS[id]);

  const setTab = (nextTabId) => {
    const allowed = section.tabIds.includes(nextTabId) ? nextTabId : section.defaultTab;
    setSearchParams({ section: sectionId, tab: allowed }, { replace: true });
  };

  const [loading, setLoading] = useState(sectionId !== 'connect');
  const [error, setError] = useState('');

  const [apiKeys, setApiKeys] = useState([]);
  const [workspaceTags, setWorkspaceTags] = useState([]);
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [selectedAutomationKeyId, setSelectedAutomationKeyId] = useState('');
  const [submissionTagIds, setSubmissionTagIds] = useState([]);
  const [lifecycleFromName, setLifecycleFromName] = useState('');
  const [lifecycleFromEmail, setLifecycleFromEmail] = useState('');
  const [lifecycleReplyTo, setLifecycleReplyTo] = useState('');
  const [lifecycleSteps, setLifecycleSteps] = useState([]);
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [automationSaved, setAutomationSaved] = useState(false);
  const [planEmails, setPlanEmails] = useState(null);

  const [gdprSettings, setGdprSettings] = useState(null);
  const [compliance, setCompliance] = useState(null);
  const [auditLog, setAuditLog] = useState([]);
  const [gdprRequests, setGdprRequests] = useState([]);
  const [retentionDays, setRetentionDays] = useState(365);
  const [policyVersion, setPolicyVersion] = useState('1.0');
  const [policyContent, setPolicyContent] = useState('');
  const [gdprSettingsError, setGdprSettingsError] = useState('');

  const auth = useCallback(() => ({
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  }), []);

  const loadKeys = async () => {
    const r = await axios.get(`${API}/workspaces/${workspaceId}/api-keys`, auth());
    setApiKeys(r.data);
  };

  const loadAutomationResources = async () => {
    const [tagsRes, templatesRes, statsRes] = await Promise.all([
      axios.get(`${API}/workspaces/${workspaceId}/tags`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/email-templates`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/stats`, auth()),
    ]);
    setWorkspaceTags(tagsRes.data);
    setEmailTemplates(templatesRes.data);
    setPlanEmails(statsRes.data.plan_emails);
    await loadKeys();
  };

  const loadGdpr = async () => {
    const [settings, comp, audit, reqs] = await Promise.all([
      axios.get(`${API}/workspaces/${workspaceId}/gdpr/settings`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/gdpr/compliance`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/gdpr/audit-log`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/gdpr/requests`, auth()),
    ]);
    setGdprSettings(settings.data);
    setCompliance(comp.data);
    setAuditLog(audit.data);
    setGdprRequests(reqs.data);
  };

  useEffect(() => {
    if (sectionId === 'connect') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const loaders = {
      automation: loadAutomationResources,
      workflows: async () => {},
      gdpr: loadGdpr,
    };
    (loaders[tab] || (async () => {}))()
      .catch((e) => setError(e.response?.data?.message || e.response?.data?.error || 'Failed to load'))
      .finally(() => setLoading(false));
  }, [workspaceId, tab, sectionId, auth]);

  useEffect(() => {
    if (!selectedAutomationKeyId || apiKeys.length === 0) return;
    const key = apiKeys.find((k) => String(k.id) === String(selectedAutomationKeyId));
    if (!key) return;
    setSubmissionTagIds(key.submission_tag_ids || []);
    setLifecycleFromName(key.lifecycle_from_name || '');
    setLifecycleFromEmail(key.lifecycle_from_email || '');
    setLifecycleReplyTo(key.lifecycle_reply_to || '');
    setLifecycleSteps(lifecycleStepsFromKey(key));
    setAutomationSaved(false);
  }, [selectedAutomationKeyId, apiKeys]);

  useEffect(() => {
    if (tab !== 'automation' || apiKeys.length === 0 || selectedAutomationKeyId) return;
    const active = apiKeys.find((k) => k.is_active);
    if (active) setSelectedAutomationKeyId(String(active.id));
  }, [tab, apiKeys, selectedAutomationKeyId]);

  const toggleSubmissionTag = (tagId) => {
    setSubmissionTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
    setAutomationSaved(false);
  };

  const updateLifecycleStep = (index, field, value) => {
    setLifecycleSteps((prev) => prev.map((step, i) => (i === index ? { ...step, [field]: value } : step)));
    setAutomationSaved(false);
  };

  const addLifecycleStep = () => {
    setLifecycleSteps((prev) => [...prev, emptyLifecycleStep(prev.length + 1)]);
    setAutomationSaved(false);
  };

  const removeLifecycleStep = (index) => {
    setLifecycleSteps((prev) => prev.filter((_, i) => i !== index));
    setAutomationSaved(false);
  };

  const saveAutomation = async () => {
    if (!selectedAutomationKeyId) {
      setError('Select an API key to save automation to.');
      return;
    }
    if (lifecycleSteps.length > 0) {
      const missingTemplate = lifecycleSteps.find((s) => !s.email_template_id);
      const missingSubject = lifecycleSteps.find((s) => !s.subject?.trim());
      if (missingTemplate) {
        setError('Each lifecycle step needs an email template.');
        return;
      }
      if (missingSubject) {
        setError('Each lifecycle step needs a subject line.');
        return;
      }
      if (!lifecycleFromEmail.trim() || !lifecycleFromName.trim()) {
        setError('From name and from email are required when lifecycle emails are configured.');
        return;
      }
    }
    setSavingAutomation(true);
    setError('');
    setAutomationSaved(false);
    try {
      await axios.put(
        `${API}/workspaces/${workspaceId}/api-keys/${selectedAutomationKeyId}`,
        {
          submission_tag_ids: submissionTagIds,
          lifecycle_from_name: lifecycleFromName.trim() || null,
          lifecycle_from_email: lifecycleFromEmail.trim() || null,
          lifecycle_reply_to: lifecycleReplyTo.trim() || null,
          lifecycle_steps: lifecycleSteps.map((s) => ({
            name: s.name.trim(),
            delay_days: Number(s.delay_days) || 0,
            email_template_id: s.email_template_id ? Number(s.email_template_id) : null,
            subject: s.subject.trim(),
            is_active: s.is_active !== false,
          })),
        },
        auth()
      );
      await loadKeys();
      setAutomationSaved(true);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not save automation');
    } finally {
      setSavingAutomation(false);
    }
  };

  const saveGdprSettings = async () => {
    const privacyUrl = (gdprSettings.privacy_policy_url || '').trim();
    const urlError = privacyPolicyUrlError(privacyUrl);
    if (urlError) {
      setGdprSettingsError(urlError);
      return;
    }

    setGdprSettingsError('');
    try {
      await axios.put(`${API}/workspaces/${workspaceId}/gdpr/settings`, {
        require_gdpr_consent: gdprSettings.require_gdpr_consent,
        gdpr_consent_text: gdprSettings.gdpr_consent_text,
        privacy_policy_url: privacyUrl || null,
      }, auth());
      await loadGdpr();
    } catch (e) {
      const errors = e.response?.data?.errors;
      const firstField = errors && Object.values(errors)[0]?.[0];
      setGdprSettingsError(firstField || e.response?.data?.message || 'Could not save GDPR settings');
    }
  };

  const addRetention = async () => {
    await axios.post(`${API}/workspaces/${workspaceId}/gdpr/retention-policies`, {
      policy_type: 'inactive_contact',
      retention_days: retentionDays,
      description: `Auto-delete inactive contacts after ${retentionDays} days`,
    }, auth());
    await loadGdpr();
  };

  const publishPolicy = async () => {
    await axios.post(`${API}/workspaces/${workspaceId}/gdpr/privacy-policies`, {
      version: policyVersion,
      content: policyContent,
    }, auth());
    setPolicyContent('');
    await loadGdpr();
  };

  return (
    <Layout title={section.title}>
      <div className="camp-card-full" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>{section.title}</h1>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
          {section.description}
        </p>
      </div>

      {sectionTabs.length > 1 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {sectionTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn ${tab === t.id ? 'btn--primary' : 'btn--secondary'} btn--sm`}
              onClick={() => setTab(t.id)}
              style={tab === t.id ? undefined : { background: 'transparent' }}
            >
              <t.icon style={{ marginRight: 6 }} /> {t.label}
            </button>
          ))}
        </div>
      )}
      {sectionTabs.length === 1 && <div style={{ marginBottom: 16 }} />}

      {sectionId === 'connect' && (
        <IntegrationsConnectPanel
          workspaceId={workspaceId}
          demoMode={demoMode}
          searchParams={searchParams}
          setSearchParams={setSearchParams}
        />
      )}

      {sectionId !== 'connect' && error && (
        <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>
      )}
      {sectionId !== 'connect' && loading && (
        <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
      )}

      {!loading && tab === 'workflows' && (
        <WorkflowsPanel workspaceId={workspaceId} auth={auth} demoMode={demoMode} />
      )}

      {!loading && tab === 'automation' && (
        <div className="camp-card-full">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Form automation</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>
            When someone submits your form: apply tags, then run an email lifecycle (welcome email, reminders, etc.).
            Delays are counted <strong>after the previous email</strong> in the sequence.
          </p>

          {planEmails && planEmails.limit != null && (
            <div style={{
              marginBottom: 16, padding: 12, borderRadius: 8, fontSize: 13,
              background: planEmails.remaining === 0 ? 'var(--danger-bg, #fef2f2)' : 'var(--bg-subtle)',
              border: `1px solid ${planEmails.remaining === 0 ? '#fecaca' : 'var(--border)'}`,
            }}>
              <strong>Plan email allowance ({planEmails.plan_name}):</strong>{' '}
              {planEmails.used} / {planEmails.limit} used this month
              {planEmails.from_integrations > 0 && (
                <span style={{ color: 'var(--text-muted)' }}> ({planEmails.from_integrations} from form automation)</span>
              )}
              {planEmails.remaining === 0 && (
                <span style={{ display: 'block', marginTop: 6, color: 'var(--danger, #dc2626)' }}>
                  Monthly limit reached — lifecycle emails will not send until next month or you upgrade your plan.
                </span>
              )}
            </div>
          )}

          <div className="luxury-modal-field" style={{ marginBottom: 20 }}>
            <label className="luxury-modal-label">API key</label>
            <select
              className="luxury-modal-input"
              value={selectedAutomationKeyId}
              onChange={(e) => setSelectedAutomationKeyId(e.target.value)}
              style={{ width: '100%', maxWidth: 420 }}
            >
              <option value="">Select API key…</option>
              {apiKeys.filter((k) => k.is_active).map((k) => (
                <option key={k.id} value={k.id}>{k.name} ({k.key_prefix}…)</option>
              ))}
            </select>
          </div>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Tags on submit</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 0, marginBottom: 8 }}>
            Contacts who submit this form will receive these tags automatically.
          </p>
          {workspaceTags.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No tags yet — create tags in Contacts first.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
              {workspaceTags.map((tag) => (
                <label key={tag.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={submissionTagIds.includes(tag.id)}
                    onChange={() => toggleSubmissionTag(tag.id)}
                  />
                  <span style={{
                    padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                    backgroundColor: tag.color + '22', color: tag.color, border: `1px solid ${tag.color}44`,
                  }}>{tag.name}</span>
                </label>
              ))}
            </div>
          )}

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Email lifecycle</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 0, marginBottom: 12 }}>
            Example: Step 1 welcome (0 days) → Step 2 reminder (3 days later) → Step 3 final nudge (5 days later).
            Uses your saved email templates. Requires a verified sending domain.
          </p>

          <div className="luxury-modal-row" style={{ marginBottom: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">From name</label>
              <input className="luxury-modal-input" value={lifecycleFromName} onChange={(e) => { setLifecycleFromName(e.target.value); setAutomationSaved(false); }} placeholder="Your Company" />
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">From email</label>
              <input type="email" className="luxury-modal-input" value={lifecycleFromEmail} onChange={(e) => { setLifecycleFromEmail(e.target.value); setAutomationSaved(false); }} placeholder="hello@yourdomain.com" />
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">Reply-to (optional)</label>
              <input type="email" className="luxury-modal-input" value={lifecycleReplyTo} onChange={(e) => { setLifecycleReplyTo(e.target.value); setAutomationSaved(false); }} placeholder="support@yourdomain.com" />
            </div>
          </div>

          {emailTemplates.length === 0 && lifecycleSteps.length > 0 && (
            <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>
              Create email templates first (Email Templates in the sidebar).
            </div>
          )}

          <div style={{ overflowX: 'auto' }}>
            <table className="camp-table" style={{ width: '100%', minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Step name</th>
                  <th style={{ width: 120 }}>Days after previous</th>
                  <th>Email template</th>
                  <th>Subject line</th>
                  <th style={{ width: 48 }} />
                </tr>
              </thead>
              <tbody>
                {lifecycleSteps.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--text-muted)', fontSize: 13, padding: 16 }}>
                      No lifecycle steps yet. Add a welcome email or a full drip sequence.
                    </td>
                  </tr>
                ) : lifecycleSteps.map((step, index) => (
                  <tr key={index}>
                    <td style={{ verticalAlign: 'middle', fontWeight: 600 }}>{index + 1}</td>
                    <td>
                      <input
                        className="luxury-modal-input"
                        value={step.name}
                        onChange={(e) => updateLifecycleStep(index, 'name', e.target.value)}
                        placeholder="Welcome email"
                        style={{ width: '100%' }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        className="luxury-modal-input"
                        value={step.delay_days}
                        onChange={(e) => updateLifecycleStep(index, 'delay_days', e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </td>
                    <td>
                      <TemplatePickerDropdown
                        workspaceId={workspaceId}
                        auth={auth}
                        value={step.email_template_id}
                        preferSubject
                        disabled={demoMode}
                        onChange={({ email_template_id, subject }) => {
                          setLifecycleSteps((prev) => prev.map((s, i) => {
                            if (i !== index) return s;
                            const next = { ...s, email_template_id };
                            if (subject && !String(s.subject || '').trim()) {
                              next.subject = subject;
                            }
                            return next;
                          }));
                        }}
                      />
                    </td>
                    <td>
                      <input
                        className="luxury-modal-input"
                        value={step.subject}
                        onChange={(e) => updateLifecycleStep(index, 'subject', e.target.value)}
                        placeholder="Welcome {{first_name}}!"
                        style={{ width: '100%' }}
                      />
                    </td>
                    <td>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => removeLifecycleStep(index)} title="Remove step">
                        <FaTrash />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!demoMode && (
          <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={addLifecycleStep} disabled={!selectedAutomationKeyId}>
              <FaPlus /> Add step
            </button>
            <button type="button" className="btn btn--primary" onClick={saveAutomation} disabled={savingAutomation || !selectedAutomationKeyId}>
              {savingAutomation ? 'Saving…' : 'Save automation'}
            </button>
            {automationSaved && <span style={{ color: 'var(--success, #16a34a)', fontSize: 13 }}>Saved</span>}
          </div>
          )}
        </div>
      )}

      {!loading && tab === 'gdpr' && gdprSettings && (
        <div style={{ display: 'grid', gap: 16 }}>
          {compliance && (
            <div className="camp-card">
              <h2 style={{ fontSize: 16, marginTop: 0 }}>Compliance checklist ({compliance.percent}%)</h2>
              <ul>{compliance.items.map((i) => (
                <li key={i.key}>{i.ok ? '✓' : '○'} {i.label}</li>
              ))}</ul>
            </div>
          )}
          <div className="camp-card">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Consent settings</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <input type="checkbox" checked={!!gdprSettings.require_gdpr_consent} onChange={(e) => setGdprSettings({ ...gdprSettings, require_gdpr_consent: e.target.checked })} disabled={demoMode} />
              Require explicit GDPR consent on forms
            </label>
            <textarea className="luxury-modal-input" rows={3} style={{ width: '100%' }} value={gdprSettings.gdpr_consent_text || ''} onChange={(e) => setGdprSettings({ ...gdprSettings, gdpr_consent_text: e.target.value })} placeholder={DEFAULT_CONSENT} readOnly={demoMode} />
            <input
              className="luxury-modal-input"
              style={{ width: '100%', marginTop: 8 }}
              type="url"
              placeholder="https://example.com/privacy"
              value={gdprSettings.privacy_policy_url || ''}
              onChange={(e) => {
                setGdprSettings({ ...gdprSettings, privacy_policy_url: e.target.value });
                if (gdprSettingsError) setGdprSettingsError('');
              }}
              readOnly={demoMode}
              aria-invalid={!!gdprSettingsError}
            />
            {gdprSettingsError && (
              <p style={{ color: 'var(--danger)', fontSize: 13, margin: '8px 0 0' }}>{gdprSettingsError}</p>
            )}
            {!demoMode && (
            <button type="button" className="btn btn--primary" style={{ marginTop: 8 }} onClick={saveGdprSettings}>Save settings</button>
            )}
          </div>
          <div className="camp-card">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Retention policy</h2>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="number" className="luxury-modal-input" value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} style={{ width: 120 }} readOnly={demoMode} />
              <span>days inactive → auto-delete</span>
              {!demoMode && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={addRetention}>Add policy</button>
              )}
            </div>
          </div>
          <div className="camp-card">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Privacy policy version</h2>
            <input className="luxury-modal-input" placeholder="Version e.g. 1.0" value={policyVersion} onChange={(e) => setPolicyVersion(e.target.value)} readOnly={demoMode} />
            <textarea className="luxury-modal-input" rows={6} style={{ width: '100%', marginTop: 8 }} placeholder="Policy content (markdown or HTML)" value={policyContent} onChange={(e) => setPolicyContent(e.target.value)} readOnly={demoMode} />
            {!demoMode && (
            <button type="button" className="btn btn--primary" style={{ marginTop: 8 }} onClick={publishPolicy}>Publish</button>
            )}
          </div>
          <div className="camp-card">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Data requests ({gdprRequests.length})</h2>
            <ul>{gdprRequests.slice(0, 10).map((r) => (
              <li key={r.id}>{r.email} — {r.request_type} — {r.status}</li>
            ))}</ul>
          </div>
          <div className="camp-card">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Audit log</h2>
            <ul style={{ maxHeight: 200, overflow: 'auto' }}>{auditLog.slice(0, 20).map((a) => (
              <li key={a.id}>{a.action} — {new Date(a.created_at).toLocaleString()}</li>
            ))}</ul>
          </div>
        </div>
      )}
    </Layout>
  );
}
