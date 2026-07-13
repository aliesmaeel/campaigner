import React, { useState, useEffect, useCallback } from 'react';
import { API_BASE as API } from '../config';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import { FaKey, FaCode, FaShieldAlt, FaChartBar, FaCopy, FaTrash, FaPlus, FaEnvelope, FaPlug } from 'react-icons/fa';

const TABS = [
  { id: 'zapier', label: 'Zapier', icon: FaPlug },
  { id: 'keys', label: 'API Keys', icon: FaKey },
  { id: 'mapping', label: 'Field mapping', icon: FaCode },
  { id: 'automation', label: 'Automation', icon: FaEnvelope },
  { id: 'limits', label: 'Rate limits', icon: FaChartBar },
  { id: 'gdpr', label: 'GDPR', icon: FaShieldAlt },
  { id: 'embed', label: 'Embed', icon: FaCode },
];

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

const DEFAULT_SAMPLE_JSON = `{
  "email": "test@example.com",
  "first_name": "John",
  "last_name": "Doe",
  "subject": "Pricing question",
  "message": "I'd like to learn more about your plans."
}`;

/** Campaigner contact fields customers can map their HTML form `name` attributes to. */
const CAMPAIGNER_FORM_FIELDS = [
  { key: 'email', label: 'Email', required: true, hint: 'Required. The email input on your form.', placeholder: 'email' },
  { key: 'full_name', label: 'Full name', hint: 'Use when you have one name field instead of first + last.', placeholder: 'name' },
  { key: 'first_name', label: 'First name', placeholder: 'first_name' },
  { key: 'last_name', label: 'Last name', placeholder: 'last_name' },
  { key: 'phone', label: 'Phone', placeholder: 'phone' },
  { key: 'company', label: 'Company', placeholder: 'company' },
  { key: 'business_type', label: 'Business type', placeholder: 'business_type' },
  { key: 'job_title', label: 'Job title', placeholder: 'job_title' },
  { key: 'subject', label: 'Subject', hint: 'Stored on the contact as a custom field.', placeholder: 'subject' },
  { key: 'notes', label: 'Message / notes', hint: 'Longer text such as a message or enquiry body.', placeholder: 'message' },
  { key: 'date_of_birth', label: 'Date of birth', placeholder: 'date_of_birth' },
];

function emptyMappingRows() {
  return Object.fromEntries(CAMPAIGNER_FORM_FIELDS.map((f) => [f.key, '']));
}

function mappingToRows(fieldMapping) {
  const rows = emptyMappingRows();
  if (!fieldMapping || typeof fieldMapping !== 'object') return rows;
  Object.entries(fieldMapping).forEach(([key, values]) => {
    if (!rows.hasOwnProperty(key)) return;
    const list = Array.isArray(values) ? values : [values];
    rows[key] = list.filter(Boolean).join(', ');
  });
  return rows;
}

function rowsToMapping(rows) {
  const field_mapping = {};
  Object.entries(rows).forEach(([key, value]) => {
    const names = String(value)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length > 0) field_mapping[key] = names;
  });
  return field_mapping;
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
  const [tab, setTab] = useState('zapier');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [apiKeys, setApiKeys] = useState([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [plainKey, setPlainKey] = useState(null);

  const [sampleJson, setSampleJson] = useState(DEFAULT_SAMPLE_JSON);
  const [mappingResult, setMappingResult] = useState(null);
  const [selectedMappingKeyId, setSelectedMappingKeyId] = useState('');
  const [mappingRows, setMappingRows] = useState(emptyMappingRows);
  const [savingMapping, setSavingMapping] = useState(false);
  const [mappingSaved, setMappingSaved] = useState(false);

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
  const [publicContactsUrl, setPublicContactsUrl] = useState(`${API}/contacts`);

  const [rateStats, setRateStats] = useState(null);
  const [blocks, setBlocks] = useState([]);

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

  const loadZapier = async () => {
    const [keysRes, endpointRes] = await Promise.all([
      axios.get(`${API}/workspaces/${workspaceId}/api-keys`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/integrations/public-endpoint`, auth()),
    ]);
    setApiKeys(keysRes.data);
    if (endpointRes.data?.contacts_url) {
      setPublicContactsUrl(endpointRes.data.contacts_url);
    }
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

  const loadRate = async () => {
    const [stats, bl] = await Promise.all([
      axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/stats`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/blocks`, auth()),
    ]);
    setRateStats(stats.data);
    setBlocks(bl.data);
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
    setLoading(true);
    setError('');
    const loaders = {
      zapier: loadZapier,
      keys: loadKeys,
      mapping: loadKeys,
      automation: loadAutomationResources,
      limits: loadRate,
      gdpr: loadGdpr,
      embed: loadKeys,
    };
    (loaders[tab] || loadKeys)()
      .catch((e) => setError(e.response?.data?.message || e.response?.data?.error || 'Failed to load'))
      .finally(() => setLoading(false));
  }, [workspaceId, tab, auth]);

  useEffect(() => {
    if (!selectedMappingKeyId || apiKeys.length === 0) return;
    const key = apiKeys.find((k) => String(k.id) === String(selectedMappingKeyId));
    if (!key) return;
    setMappingRows(mappingToRows(key.field_mapping));
    setMappingSaved(false);
  }, [selectedMappingKeyId, apiKeys]);

  useEffect(() => {
    if (tab !== 'mapping' || apiKeys.length === 0 || selectedMappingKeyId) return;
    const active = apiKeys.find((k) => k.is_active);
    if (active) setSelectedMappingKeyId(String(active.id));
  }, [tab, apiKeys, selectedMappingKeyId]);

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

  const createKey = async () => {
    if (!newKeyName.trim()) return;
    setError('');
    try {
      const r = await axios.post(`${API}/workspaces/${workspaceId}/api-keys`, { name: newKeyName.trim() }, auth());
      setPlainKey(r.data.plain_key);
      setNewKeyName('');
      await loadKeys();
    } catch (e) {
      setError(e.response?.data?.message || 'Could not create key');
    }
  };

  const revokeKey = async (id) => {
    if (!window.confirm('Revoke this API key?')) return;
    await axios.delete(`${API}/workspaces/${workspaceId}/api-keys/${id}`, auth());
    await loadKeys();
  };

  const testMapping = async () => {
    try {
      setError('');
      setMappingSaved(false);
      const sample = JSON.parse(sampleJson);
      const mapping = rowsToMapping(mappingRows);
      const r = await axios.post(`${API}/workspaces/${workspaceId}/field-mapping/suggest`, { sample_submission: sample }, auth());
      setMappingResult({ ...r.data, mapping_used: mapping });
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Invalid JSON in sample submission' : (e.response?.data?.message || 'Mapping test failed'));
    }
  };

  const saveMapping = async () => {
    if (!selectedMappingKeyId) {
      setError('Select an API key to save mapping to.');
      return;
    }
    const field_mapping = rowsToMapping(mappingRows);
    if (!field_mapping.email?.length) {
      setError('Email mapping is required — enter your form’s email field name.');
      return;
    }
    setSavingMapping(true);
    setError('');
    setMappingSaved(false);
    try {
      await axios.put(
        `${API}/workspaces/${workspaceId}/api-keys/${selectedMappingKeyId}`,
        { field_mapping },
        auth()
      );
      await loadKeys();
      setMappingSaved(true);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not save mapping');
    } finally {
      setSavingMapping(false);
    }
  };

  const updateMappingRow = (key, value) => {
    setMappingRows((prev) => ({ ...prev, [key]: value }));
    setMappingSaved(false);
  };

  const applySuggestedMapping = () => {
    if (!mappingResult?.auto_detected) return;
    setMappingRows((prev) => {
      const next = { ...prev };
      Object.entries(mappingResult.auto_detected).forEach(([field, keys]) => {
        if (keys?.length && field in next) {
          next[field] = keys.join(', ');
        }
      });
      return next;
    });
    setMappingSaved(false);
  };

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

  const embedSnippet = (keyPrefix) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';
    const keyPlaceholder = plainKey || 'YOUR_API_KEY';
    return `<!-- Campaigner form integration -->
<script>
window.CampaignerConfig = {
  apiKey: '${keyPlaceholder}',
  apiUrl: '${origin}/api',
  formType: 'contact_form',
  requireConsent: true,
  consentText: ${JSON.stringify(gdprSettings?.gdpr_consent_text || DEFAULT_CONSENT)},
  privacyPolicyUrl: ${JSON.stringify(gdprSettings?.privacy_policy_url || '')},
  formSelector: 'form[data-campaigner-form]',
};
</script>
<script src="${origin}/js/form-handler.js"></script>

<!-- Example form -->
<form data-campaigner-form>
  <input type="email" name="email" required placeholder="Email" />
  <input type="text" name="first_name" placeholder="First name" />
  <input type="text" name="last_name" placeholder="Last name" />
  <label><input type="checkbox" name="gdpr_consent" data-campaigner-consent /> I consent to receive emails</label>
  <button type="submit">Subscribe</button>
</form>`;
  };

  const copyText = (text) => {
    navigator.clipboard.writeText(text).catch(() => {});
  };

  return (
    <Layout title="Integrations">
      <div className="camp-card-full" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>Integrations</h1>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
          Connect Zapier, website forms, and automation with workspace API keys.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn ${tab === t.id ? 'btn--primary' : 'btn--secondary'} btn--sm`}
            onClick={() => setTab(t.id)}
          >
            <t.icon style={{ marginRight: 6 }} /> {t.label}
          </button>
        ))}
      </div>

      {error && <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>}
      {loading && <p style={{ color: 'var(--text-muted)' }}>Loading…</p>}

      {!loading && tab === 'zapier' && (
        <div className="camp-card-full">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Zapier &amp; webhooks</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.6 }}>
            Use <strong>Webhooks by Zapier</strong> (or Make / n8n) to create or update contacts from Shopify,
            WooCommerce, Typeform, and other apps. POST JSON to the endpoint below with a workspace API key.
          </p>

          <div
            style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: 8,
              padding: 12,
              marginBottom: 20,
              fontSize: 13,
              color: 'var(--text-muted)',
              lineHeight: 1.55,
            }}
          >
            <strong style={{ color: 'var(--text)' }}>Common pitfalls</strong>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              <li>Do <strong>not</strong> map the entire Shopify customer object — only the fields in the table below.</li>
              <li>You <strong>can</strong> map Shopify <strong>Tags</strong> → key <code>tags</code> (string or list is accepted). Map it as its own row only.</li>
              <li>Success must return JSON with <code>success: true</code> and <code>contact_id</code>. An HTML “Let’s get started” page means the request failed (usually missing <code>Accept: application/json</code> or bad field keys).</li>
              <li>Tags set on the API key under <strong>Automation</strong> still apply in addition to Shopify tags.</li>
            </ul>
          </div>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>1. Create an API key</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
            Open the <button type="button" className="btn btn--ghost btn--sm" onClick={() => setTab('keys')} style={{ padding: '0 4px', verticalAlign: 'baseline' }}>API Keys</button> tab,
            generate a key, and copy the full <code>pk_live_…</code> value once (the table only shows a prefix). Optionally set submission tags and automation on that key.
          </p>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>2. Endpoint</h3>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
            <code style={{ display: 'block', wordBreak: 'break-all', marginBottom: 8 }}>{publicContactsUrl}</code>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => copyText(publicContactsUrl)}>
              <FaCopy /> Copy URL
            </button>
          </div>
          {publicContactsUrl.includes('localhost') && (
            <p style={{ fontSize: 13, color: 'var(--danger, #dc2626)', marginTop: 0 }}>
              This looks like a local URL — Zapier cannot reach localhost. Run <code>./start-project</code> so ngrok sets <code>PUBLIC_API_URL</code>, then refresh this page.
            </p>
          )}

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>3. Headers (required)</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
            In Zapier, add two header rows. The header <strong>name</strong> for auth must be <code>Authorization</code>
            (not <code>Bearer</code>). The value is <code>Bearer</code> + space + your full API key.
          </p>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 8 }}>
            <table className="camp-table" style={{ width: '100%', margin: 0 }}>
              <thead>
                <tr>
                  <th style={{ width: '40%' }}>Header name</th>
                  <th>Header value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>Authorization</code></td>
                  <td><code>Bearer pk_live_YOUR_FULL_KEY</code></td>
                </tr>
                <tr>
                  <td><code>Accept</code></td>
                  <td><code>application/json</code></td>
                </tr>
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            style={{ marginBottom: 16 }}
            onClick={() => copyText('Authorization: Bearer pk_live_YOUR_FULL_KEY\nAccept: application/json')}
          >
            <FaCopy /> Copy headers checklist
          </button>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 0 }}>
            You can also put <code>api_key</code> in the JSON body instead of the Authorization header.
          </p>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>4. Shopify → Data field mapping</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
            Payload Type: <strong>json</strong>. Add <strong>only</strong> these rows (left key typed exactly; right = Shopify pill or literal):
          </p>
          <div style={{ overflowX: 'auto', marginBottom: 16 }}>
            <table className="camp-table" style={{ width: '100%', minWidth: 480 }}>
              <thead>
                <tr>
                  <th style={{ width: '28%' }}>Key (type exactly)</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>email</code></td>
                  <td>Shopify <strong>Email</strong> (required)</td>
                </tr>
                <tr>
                  <td><code>first_name</code></td>
                  <td>Shopify <strong>First Name</strong></td>
                </tr>
                <tr>
                  <td><code>last_name</code></td>
                  <td>Shopify <strong>Last Name</strong></td>
                </tr>
                <tr>
                  <td><code>subscribe</code></td>
                  <td>Type literal <code>true</code></td>
                </tr>
                <tr>
                  <td><code>gdpr_consent</code></td>
                  <td>Type literal <code>true</code> (required if this workspace enforces GDPR)</td>
                </tr>
                <tr>
                  <td><code>source</code></td>
                  <td>Type literal <code>shopify</code></td>
                </tr>
                <tr>
                  <td><code>tags</code></td>
                  <td>Shopify <strong>Tags</strong> (optional — string like <code>vip, newsletter</code> or Shopify’s list is fine)</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>5. Sample JSON payload</h3>
          <pre style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: 12,
            fontSize: 12,
            overflowX: 'auto',
            marginBottom: 8,
          }}
          >
{`{
  "email": "customer@example.com",
  "first_name": "Ada",
  "last_name": "Lovelace",
  "phone": "+1 555 0100",
  "company": "Analytical Engines",
  "subscribe": true,
  "gdpr_consent": true,
  "source": "shopify",
  "tags": "vip, newsletter"
}`}
          </pre>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            style={{ marginBottom: 16 }}
            onClick={() => copyText(`{
  "email": "customer@example.com",
  "first_name": "Ada",
  "last_name": "Lovelace",
  "phone": "+1 555 0100",
  "company": "Analytical Engines",
  "subscribe": true,
  "gdpr_consent": true,
  "source": "shopify",
  "tags": "vip, newsletter"
}`)}
          >
            <FaCopy /> Copy sample
          </button>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>6. Zapier steps</h3>
          <ol style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.7, paddingLeft: 20, marginTop: 0 }}>
            <li>Trigger: Shopify <strong>New Customer</strong> (or another app event).</li>
            <li>Action: <strong>Webhooks by Zapier → POST</strong>.</li>
            <li>URL: copy the endpoint above. Payload Type: <strong>json</strong>.</li>
            <li>Add both headers from step 3.</li>
            <li>Map only the Data keys from step 4 — one key/value row each.</li>
            <li>Test step: Data out must be JSON with <code>{`"success": true`}</code> and a <code>contact_id</code> (HTTP 200 or 201).</li>
            <li>Publish the Zap, create a real Shopify customer, then check <strong>Contacts</strong>.</li>
          </ol>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 0 }}>
            Contacts are upserted by email. API-key submission tags and drip automation still apply when configured on the key.
          </p>
        </div>
      )}

      {!loading && tab === 'keys' && (
        <div className="camp-card-full">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>API keys</h2>
          {!demoMode && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input className="luxury-modal-input" placeholder="Key name (e.g. Contact Form)" value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} />
            <button type="button" className="btn btn--primary" onClick={createKey}><FaPlus /> Generate</button>
          </div>
          )}
          {plainKey && (
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
              <strong>Copy this key now — it won&apos;t be shown again:</strong>
              <code style={{ display: 'block', marginTop: 8, wordBreak: 'break-all' }}>{plainKey}</code>
              <button type="button" className="btn btn--secondary btn--sm" style={{ marginTop: 8 }} onClick={() => copyText(plainKey)}><FaCopy /> Copy</button>
            </div>
          )}
          <table className="camp-table" style={{ width: '100%' }}>
            <thead><tr><th>Name</th><th>Prefix</th><th>Daily limit</th><th>Last used</th><th /></tr></thead>
            <tbody>
              {apiKeys.filter((k) => k.is_active).map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td><code>{k.key_prefix}…</code></td>
                  <td>{k.rate_limit_daily}</td>
                  <td>{k.last_used_at ? new Date(k.last_used_at).toLocaleString() : '—'}</td>
                  <td>{!demoMode && <button type="button" className="btn btn--ghost btn--sm" onClick={() => revokeKey(k.id)}><FaTrash /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'mapping' && (
        <div className="camp-card-full">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Field mapping</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>
            Map your website form fields to SwiftCampaign contact fields. Saved per API key — used when that key submits forms.
          </p>

          <div className="luxury-modal-field" style={{ marginBottom: 16 }}>
            <label className="luxury-modal-label">API key</label>
            <select
              className="luxury-modal-input"
              value={selectedMappingKeyId}
              onChange={(e) => { setSelectedMappingKeyId(e.target.value); setMappingSaved(false); }}
              style={{ width: '100%', maxWidth: 420 }}
            >
              <option value="">Select API key…</option>
              {apiKeys.filter((k) => k.is_active).map((k) => (
                <option key={k.id} value={k.id}>{k.name} ({k.key_prefix}…)</option>
              ))}
            </select>
          </div>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Field mapping</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 0, marginBottom: 12 }}>
            For each SwiftCampaign field, enter the <code>name</code> attribute from your HTML form.
            Leave blank if your form does not have that field. Use commas for multiple aliases (e.g. <code>email, user_email</code>).
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table className="camp-table" style={{ width: '100%', minWidth: 560 }}>
              <thead>
                <tr>
                  <th style={{ width: '28%' }}>SwiftCampaign field</th>
                  <th style={{ width: '32%' }}>Description</th>
                  <th>Your form field name(s)</th>
                </tr>
              </thead>
              <tbody>
                {CAMPAIGNER_FORM_FIELDS.map((field) => (
                  <tr key={field.key}>
                    <td style={{ verticalAlign: 'middle' }}>
                      <strong>{field.label}</strong>
                      {field.required && (
                        <span style={{ color: 'var(--danger, #dc2626)', marginLeft: 4 }}>*</span>
                      )}
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, fontFamily: 'monospace' }}>
                        {field.key}
                      </div>
                    </td>
                    <td style={{ verticalAlign: 'middle', fontSize: 12, color: 'var(--text-muted)' }}>
                      {field.hint || 'Optional contact data.'}
                    </td>
                    <td style={{ verticalAlign: 'middle' }}>
                      <input
                        type="text"
                        className="luxury-modal-input"
                        value={mappingRows[field.key] || ''}
                        onChange={(e) => updateMappingRow(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }}
                        spellCheck={false}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!demoMode && (
          <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn--primary" onClick={saveMapping} disabled={savingMapping || !selectedMappingKeyId}>
              {savingMapping ? 'Saving…' : 'Save mapping'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => { setMappingRows(emptyMappingRows()); setMappingSaved(false); }}
              disabled={!selectedMappingKeyId}
            >
              Clear all
            </button>
            {mappingSaved && <span style={{ color: 'var(--success, #16a34a)', fontSize: 13 }}>Saved</span>}
          </div>
          )}

          <hr style={{ margin: '24px 0', border: 'none', borderTop: '1px solid var(--border)' }} />

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Test with sample submission</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 0 }}>
            Paste sample JSON from your form to preview auto-detection (does not save until you click Save mapping).
          </p>
          <textarea className="luxury-modal-input" rows={8} value={sampleJson} onChange={(e) => setSampleJson(e.target.value)} style={{ width: '100%', fontFamily: 'monospace' }} />
          <button type="button" className="btn btn--secondary" style={{ marginTop: 8 }} onClick={testMapping}>Test mapping</button>
          {mappingResult && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn--secondary btn--sm" onClick={applySuggestedMapping}>Merge auto-detected into mapping</button>
              </div>
              <pre style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
                {JSON.stringify(mappingResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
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
                      <select
                        className="luxury-modal-input"
                        value={step.email_template_id}
                        onChange={(e) => updateLifecycleStep(index, 'email_template_id', e.target.value)}
                        style={{ width: '100%' }}
                      >
                        <option value="">Select template…</option>
                        {emailTemplates.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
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

      {!loading && tab === 'limits' && rateStats && (
        <div className="camp-card-full">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Rate limiting (30 days)</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginBottom: 16 }}>
            <div className="stat-card"><div className="stat-label">Submissions</div><div className="stat-value">{rateStats.totals?.submissions_30d ?? 0}</div></div>
            <div className="stat-card"><div className="stat-label">Blocked</div><div className="stat-value">{rateStats.totals?.blocks_30d ?? 0}</div></div>
            <div className="stat-card"><div className="stat-label">Integration emails (30d)</div><div className="stat-value">{rateStats.totals?.integration_emails_30d ?? 0}</div></div>
          </div>
          {rateStats.plan_emails && rateStats.plan_emails.limit != null && (
            <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 13 }}>
              <strong>Monthly plan emails ({rateStats.plan_emails.plan_name}):</strong>{' '}
              {rateStats.plan_emails.used} / {rateStats.plan_emails.limit} used
              <span style={{ color: 'var(--text-muted)' }}>
                {' '}— {rateStats.plan_emails.from_campaigns} campaigns, {rateStats.plan_emails.from_integrations} integrations
              </span>
              {rateStats.plan_emails.remaining === 0 && (
                <div style={{ marginTop: 6, color: 'var(--danger, #dc2626)' }}>Limit reached. Campaign and form automation sends are blocked.</div>
              )}
            </div>
          )}
          <h3 style={{ fontSize: 14 }}>API key usage today</h3>
          <ul>{(rateStats.api_key_usage || []).map((k) => (
            <li key={k.id}>{k.name}: {k.used_today}/{k.limit_daily} ({k.percent}%)</li>
          ))}</ul>
          <h3 style={{ fontSize: 14 }}>Recent blocks</h3>
          <ul>{blocks.slice(0, 10).map((b) => (
            <li key={b.id}>{b.blocked_value} — {b.block_reason} — {new Date(b.blocked_at).toLocaleString()}</li>
          ))}</ul>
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

      {!loading && tab === 'embed' && (
        <div className="camp-card">
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Embed snippet</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Add this to your website. Generate an API key first and replace YOUR_API_KEY if needed.</p>
          <pre style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>{embedSnippet()}</pre>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => copyText(embedSnippet())}><FaCopy /> Copy snippet</button>
        </div>
      )}
    </Layout>
  );
}
