import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaCopy, FaTrash, FaPlus, FaPlug, FaGlobe, FaChartBar, FaRobot } from 'react-icons/fa';
import CodePanel, { str, key, comment, token } from './integrations/CodePanel';
import Details from './integrations/Details';
import './integrations/IntegrationsFlow.css';

const DEFAULT_CONSENT = 'I agree to receive marketing emails and understand I can unsubscribe at any time.';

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

const DEFAULT_SAMPLE_JSON = `{
  "email": "test@example.com",
  "first_name": "John",
  "last_name": "Doe",
  "subject": "Pricing question",
  "message": "I'd like to learn more about your plans."
}`;

const CONNECT_PATHS = {
  form: {
    id: 'form',
    label: 'Website form',
    blurb: 'Connect a form on your site with an embed snippet.',
    steps: [
      { n: 1, label: 'Create API key' },
      { n: 2, label: 'Field mapping' },
      { n: 3, label: 'Embed snippet' },
    ],
  },
  zapier: {
    id: 'zapier',
    label: 'Zapier / API',
    blurb: 'Push contacts from Zapier, Make, n8n, or your own code.',
    steps: [
      { n: 1, label: 'Create API key' },
      { n: 2, label: 'Field mapping' },
      { n: 3, label: 'Endpoint & setup' },
    ],
  },
  ai: {
    id: 'ai',
    label: 'AI assistant (MCP)',
    blurb: 'Let Claude, ChatGPT or Cursor read reports, manage contacts and draft campaigns for you.',
    steps: [
      { n: 1, label: 'Add the server' },
      { n: 2, label: 'Approve access' },
    ],
  },
};

function emptyMappingRows() {
  return Object.fromEntries(CAMPAIGNER_FORM_FIELDS.map((f) => [f.key, '']));
}

function mappingToRows(fieldMapping) {
  const rows = emptyMappingRows();
  if (!fieldMapping || typeof fieldMapping !== 'object') return rows;
  Object.entries(fieldMapping).forEach(([key, values]) => {
    if (!Object.prototype.hasOwnProperty.call(rows, key)) return;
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

/** Map legacy ?tab= and path/step query into connect navigation. */
export function resolveConnectNav(searchParams) {
  const rawTab = searchParams.get('tab');
  let path = searchParams.get('path');
  let step = parseInt(searchParams.get('step'), 10);

  if (!path && rawTab) {
    if (rawTab === 'embed') {
      path = 'form';
      step = 3;
    } else if (rawTab === 'zapier') {
      path = 'zapier';
      step = 3;
    } else if (rawTab === 'mapping') {
      path = 'form';
      step = 2;
    } else if (rawTab === 'keys') {
      path = 'form';
      step = 1;
    } else if (rawTab === 'limits') {
      path = null;
      step = NaN;
    }
  }

  const connectPath = CONNECT_PATHS[path] ? path : null;
  const connectStep = connectPath && [1, 2, 3].includes(step) ? step : (connectPath ? 1 : null);
  return { connectPath, connectStep };
}

export default function IntegrationsConnectPanel({
  workspaceId,
  demoMode,
  searchParams,
  setSearchParams,
}) {
  const { connectPath, connectStep } = useMemo(
    () => resolveConnectNav(searchParams),
    [searchParams],
  );
  const pathDef = connectPath ? CONNECT_PATHS[connectPath] : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [limitsOpen, setLimitsOpen] = useState(() => searchParams.get('tab') === 'limits');

  useEffect(() => {
    if (searchParams.get('tab') === 'limits') setLimitsOpen(true);
  }, [searchParams]);

  const [apiKeys, setApiKeys] = useState([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [plainKey, setPlainKey] = useState(null);

  const [sampleJson, setSampleJson] = useState(DEFAULT_SAMPLE_JSON);
  const [mappingResult, setMappingResult] = useState(null);
  const [selectedMappingKeyId, setSelectedMappingKeyId] = useState('');
  const [mappingRows, setMappingRows] = useState(emptyMappingRows);
  const [savingMapping, setSavingMapping] = useState(false);
  const [mappingSaved, setMappingSaved] = useState(false);

  const [publicContactsUrl, setPublicContactsUrl] = useState(`${API}/contacts`);
  const [publicPurchasesUrl, setPublicPurchasesUrl] = useState(`${API}/purchases`);
  const [mcpUrl, setMcpUrl] = useState(`${API.replace(/\/api\/?$/, '')}/mcp`);
  // The API origin customers' sites must call — not window.location.origin,
  // which is the SPA (localhost:3000 in dev) and produced broken snippets.
  const [publicApiBase, setPublicApiBase] = useState(API.replace(/\/api\/?$/, ''));
  // Stored keys are hashed, so a snippet can only be pre-filled with the key
  // created in this session; for any other key the user pastes the one they saved.
  const [createdKeyId, setCreatedKeyId] = useState('');
  const [snippetKeyId, setSnippetKeyId] = useState('');
  const [rateStats, setRateStats] = useState(null);
  const [blocks, setBlocks] = useState([]);
  const [gdprSettings, setGdprSettings] = useState(null);

  const auth = useCallback(() => ({
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  }), []);

  const goHub = () => {
    setSearchParams({ section: 'connect' }, { replace: true });
  };

  const goPath = (path, step = 1) => {
    setSearchParams({ section: 'connect', path, step: String(step) }, { replace: true });
  };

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
    if (endpointRes.data?.contacts_url) setPublicContactsUrl(endpointRes.data.contacts_url);
    if (endpointRes.data?.purchases_url) setPublicPurchasesUrl(endpointRes.data.purchases_url);
    if (endpointRes.data?.public_api_base) setPublicApiBase(endpointRes.data.public_api_base);
  };

  const loadEndpoint = async () => {
    const r = await axios.get(`${API}/workspaces/${workspaceId}/integrations/public-endpoint`, auth());
    if (r.data?.mcp_url) setMcpUrl(r.data.mcp_url);
    if (r.data?.public_api_base) setPublicApiBase(r.data.public_api_base);
  };

  const loadRate = async () => {
    const [stats, bl] = await Promise.all([
      axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/stats`, auth()),
      axios.get(`${API}/workspaces/${workspaceId}/rate-limiting/blocks`, auth()),
    ]);
    setRateStats(stats.data);
    setBlocks(bl.data);
  };

  const loadGdprLight = async () => {
    try {
      const settings = await axios.get(`${API}/workspaces/${workspaceId}/gdpr/settings`, auth());
      setGdprSettings(settings.data);
    } catch {
      /* optional for embed defaults */
    }
  };

  useEffect(() => {
    setLoading(true);
    setError('');
    const tasks = [];
    if (!connectPath) {
      tasks.push(loadKeys(), loadRate());
    } else if (connectPath === 'ai') {
      tasks.push(loadEndpoint());
    } else if (connectStep === 1) {
      tasks.push(loadKeys(), loadRate());
    } else if (connectStep === 2) {
      tasks.push(loadKeys());
    } else if (connectStep === 3 && connectPath === 'form') {
      tasks.push(loadKeys(), loadGdprLight(), loadEndpoint());
    } else if (connectStep === 3 && connectPath === 'zapier') {
      tasks.push(loadZapier());
    } else {
      tasks.push(loadKeys());
    }
    Promise.all(tasks)
      .catch((e) => setError(e.response?.data?.message || e.response?.data?.error || 'Failed to load'))
      .finally(() => setLoading(false));
  }, [workspaceId, connectPath, connectStep, auth]);

  useEffect(() => {
    if (!selectedMappingKeyId || apiKeys.length === 0) return;
    const key = apiKeys.find((k) => String(k.id) === String(selectedMappingKeyId));
    if (!key) return;
    setMappingRows(mappingToRows(key.field_mapping));
    setMappingSaved(false);
  }, [selectedMappingKeyId, apiKeys]);

  useEffect(() => {
    if (connectStep !== 2 || apiKeys.length === 0 || selectedMappingKeyId) return;
    const active = apiKeys.find((k) => k.is_active);
    if (active) setSelectedMappingKeyId(String(active.id));
  }, [connectStep, apiKeys, selectedMappingKeyId]);

  const createKey = async () => {
    if (!newKeyName.trim()) return;
    setError('');
    try {
      const r = await axios.post(
        `${API}/workspaces/${workspaceId}/api-keys`,
        { name: newKeyName.trim() },
        auth(),
      );
      setPlainKey(r.data.plain_key);
      if (r.data.key?.id) {
        setSelectedMappingKeyId(String(r.data.key.id));
        setCreatedKeyId(String(r.data.key.id));
        setSnippetKeyId(String(r.data.key.id));
      }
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
      const r = await axios.post(
        `${API}/workspaces/${workspaceId}/field-mapping/suggest`,
        { sample_submission: sample },
        auth(),
      );
      setMappingResult({ ...r.data, mapping_used: mapping });
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? 'Invalid JSON in sample submission'
          : (e.response?.data?.message || 'Mapping test failed'),
      );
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
        auth(),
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
        if (keys?.length && field in next) next[field] = keys.join(', ');
      });
      return next;
    });
    setMappingSaved(false);
  };

  const snippetKey = () => {
    const activeKeys = apiKeys.filter((k) => k.is_active);
    const chosen = activeKeys.find((k) => String(k.id) === String(snippetKeyId)) || activeKeys[0] || null;
    const filled = chosen && plainKey && String(chosen.id) === createdKeyId;
    return { chosen, value: filled ? plainKey : 'YOUR_API_KEY', filled: Boolean(filled) };
  };

  const consentText = () => gdprSettings?.gdpr_consent_text || DEFAULT_CONSENT;
  const privacyUrl = () => gdprSettings?.privacy_policy_url || '';

  const embedConfig = () => `<!-- SwiftCampaign form -->
<script>
window.CampaignerConfig = {
  apiKey: '${snippetKey().value}',
  apiUrl: '${publicApiBase}/api',
  formType: 'contact_form',
  requireConsent: true,
  consentText: ${JSON.stringify(consentText())},
  privacyPolicyUrl: ${JSON.stringify(privacyUrl())},
  formSelector: 'form[data-campaigner-form]',
};
</script>
<script src="${publicApiBase}/js/form-handler.js"></script>`;

  const embedForm = () => `<!-- Example form -->
<form data-campaigner-form>
  <input type="email" name="email" required placeholder="Email" />
  <input type="text" name="first_name" placeholder="First name" />
  <input type="text" name="last_name" placeholder="Last name" />
  <label><input type="checkbox" name="gdpr_consent" data-campaigner-consent /> I consent to receive emails</label>
  <button type="submit">Subscribe</button>
</form>`;

  const embedSnippet = () => `${embedConfig()}\n\n${embedForm()}`;

  const copyText = (text) => {
    navigator.clipboard.writeText(text).catch(() => {});
  };

  const renderKeysPanel = ({ title = 'Create an API key', intro } = {}) => (
    <div>
      <h2 style={{ fontSize: 16, marginTop: 0 }}>{title}</h2>
      {intro && (
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0, marginBottom: 16 }}>{intro}</p>
      )}
      {!demoMode && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <input
            className="luxury-modal-input"
            placeholder="Key name (e.g. Contact Form)"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            style={{ flex: '1 1 200px', maxWidth: 360 }}
          />
          <button type="button" className="btn btn--primary" onClick={createKey}>
            <FaPlus /> Generate
          </button>
        </div>
      )}
      {plainKey && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
          <strong>Copy this key now — it won&apos;t be shown again:</strong>
          <code style={{ display: 'block', marginTop: 8, wordBreak: 'break-all' }}>{plainKey}</code>
          <button type="button" className="btn btn--secondary btn--sm" style={{ marginTop: 8 }} onClick={() => copyText(plainKey)}>
            <FaCopy /> Copy
          </button>
        </div>
      )}
      <table className="camp-table" style={{ width: '100%', tableLayout: 'fixed' }}>
        <thead>
          <tr>
            <th style={{ width: '20%' }}>Name</th>
            <th style={{ width: '16%' }}>Prefix</th>
            <th style={{ width: '12%' }}>Status</th>
            <th style={{ width: '18%' }}>Usage today</th>
            <th style={{ width: '24%' }}>Last used</th>
            <th style={{ width: '10%' }} />
          </tr>
        </thead>
        <tbody>
          {apiKeys.filter((k) => k.is_active).length === 0 ? (
            <tr>
              <td colSpan={6} className="camp-cell" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                No API keys yet. Generate one to get started.
              </td>
            </tr>
          ) : (
            apiKeys.filter((k) => k.is_active).map((k) => {
              const usage = (rateStats?.api_key_usage || []).find((u) => String(u.id) === String(k.id));
              const used = usage?.used_today ?? 0;
              const limit = usage?.limit_daily ?? k.rate_limit_daily ?? 0;
              const percent = usage?.percent ?? (limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0);
              return (
                <tr key={k.id}>
                  <td className="camp-cell">{k.name}</td>
                  <td className="camp-cell"><code>{k.key_prefix}…</code></td>
                  <td className="camp-cell">
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      background: 'rgba(22, 163, 74, 0.15)',
                      color: '#15803d',
                    }}>
                      Active
                    </span>
                  </td>
                  <td className="camp-cell">{used}/{limit} ({percent}%)</td>
                  <td className="camp-cell">{k.last_used_at ? new Date(k.last_used_at).toLocaleString() : '—'}</td>
                  <td className="camp-cell">
                    {!demoMode && (
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => revokeKey(k.id)} title="Revoke key">
                        <FaTrash />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  const renderMappingPanel = () => (
    <div>
      <h2 style={{ fontSize: 16, marginTop: 0 }}>Field mapping</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>
        Skip this if your fields are already named <code>email</code>, <code>first_name</code>, etc.
        Otherwise enter your field name for each row (commas for aliases).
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


      <div style={{ overflowX: 'auto' }}>
        <table className="camp-table" style={{ width: '100%', minWidth: 560 }}>
          <thead>
            <tr>
              <th style={{ width: '28%' }}>SwiftCampaign field</th>
              <th style={{ width: '32%' }}>Description</th>
              <th>Your field name(s)</th>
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
          <button
            type="button"
            className="btn btn--primary"
            onClick={saveMapping}
            disabled={savingMapping || !selectedMappingKeyId}
          >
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
        Paste sample JSON to preview auto-detection (does not save until you click Save mapping).
      </p>
      <textarea
        className="luxury-modal-input"
        rows={8}
        value={sampleJson}
        onChange={(e) => setSampleJson(e.target.value)}
        style={{ width: '100%', fontFamily: 'monospace' }}
      />
      <button type="button" className="btn btn--secondary" style={{ marginTop: 8 }} onClick={testMapping}>
        Test mapping
      </button>
      {mappingResult && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={applySuggestedMapping}>
              Merge auto-detected into mapping
            </button>
          </div>
          <pre style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
            {JSON.stringify(mappingResult, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );

  const renderEmbedPanel = () => {
    const sk = snippetKey();
    const activeKeys = apiKeys.filter((k) => k.is_active);
    const apiUrl = `${publicApiBase}/api`;
    const lines = [
      comment('<!-- SwiftCampaign form -->'),
      <>{'<script>'}</>,
      <>window.CampaignerConfig = {'{'}</>,
      <>  {key('apiKey')}: {str(<>'{token(sk.value, !sk.filled)}'</>)},</>,
      <>  {key('apiUrl')}: {str(<>'{token(apiUrl)}'</>)},</>,
      <>  {key('formType')}: {str("'contact_form'")},</>,
      <>  {key('requireConsent')}: true,</>,
      <>  {key('consentText')}: {str(JSON.stringify(consentText()))},</>,
      <>  {key('privacyPolicyUrl')}: {str(JSON.stringify(privacyUrl()))},</>,
      <>  {key('formSelector')}: {str("'form[data-campaigner-form]'")},</>,
      <>{'};'}</>,
      <>{'</script>'}</>,
      <>{'<script src='}{str(`"${publicApiBase}/js/form-handler.js"`)}{'></script>'}</>,
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: 16, margin: 0 }}>Paste this before <code>&lt;/body&gt;</code></h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '4px 0 0' }}>
              {sk.filled
                ? 'Your key and address are already filled in.'
                : activeKeys.length
                  ? 'Replace the highlighted key with the one you saved in step 1 — keys are only shown once.'
                  : 'Create a key in step 1 first, then replace the highlighted value.'}
            </p>
          </div>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => copyText(embedSnippet())}>
            <FaCopy /> Copy snippet
          </button>
        </div>

        <CodePanel
          file="index.html"
          lang="HTML"
          lines={lines}
          copyText={embedSnippet()}
          onCopy={copyText}
          controls={activeKeys.length > 0 ? (
            <select
              className="icode__select"
              value={sk.chosen ? String(sk.chosen.id) : ''}
              onChange={(e) => setSnippetKeyId(e.target.value)}
              aria-label="API key used in the snippet"
            >
              {activeKeys.map((k) => (
                <option key={k.id} value={k.id}>Key: {k.name} ({k.key_prefix}…)</option>
              ))}
            </select>
          ) : (
            <button type="button" className="icode__btn" onClick={() => goPath('form', 1)}>Create a key</button>
          )}
        />
        {publicApiBase.includes('localhost') && (
          <p style={{ fontSize: 13, color: 'var(--danger, #dc2626)', margin: 0 }}>
            The address is local — a live website cannot reach it. Run <code>./start-project</code> so ngrok sets <code>PUBLIC_API_URL</code>, then refresh.
          </p>
        )}

        <Details label="Example form markup & consent text">
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
            Any form with <code>data-campaigner-form</code> works; field names follow your mapping from step 2.
            The consent checkbox is required while GDPR consent is enforced.
          </p>
          <CodePanel
            file="form.html"
            lang="HTML"
            lines={embedForm().split('\n').map((l) => <>{l}</>)}
            copyText={embedForm()}
            onCopy={copyText}
          />
        </Details>
      </div>
    );
  };

  const ZAPIER_SAMPLE = `{
  "email": "customer@example.com",
  "first_name": "Ada",
  "last_name": "Lovelace",
  "subscribe": true,
  "gdpr_consent": true,
  "source": "shopify",
  "tags": "vip, newsletter"
}`;

  const renderZapierPanel = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 16, margin: 0 }}>In your Zap, add a <strong>Webhooks → POST</strong> step</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '4px 0 0' }}>Three settings. Everything else is optional.</p>
      </div>

      <div className="ikv">
        <span className="ikv__k">URL</span>
        <span><code>{publicContactsUrl}</code> <button type="button" className="btn btn--ghost btn--sm" onClick={() => copyText(publicContactsUrl)} title="Copy URL"><FaCopy /></button></span>
        <span className="ikv__k">Header</span>
        <code>Authorization: Bearer {plainKey ? <span className="tok">{plainKey}</span> : <span className="tok tok--warn">YOUR_FULL_KEY</span>}</code>
        <span className="ikv__k">Body</span>
        <span style={{ color: 'var(--text-muted)' }}>JSON — map only the keys below</span>
      </div>
      {publicContactsUrl.includes('localhost') && (
        <p style={{ fontSize: 13, color: 'var(--danger, #dc2626)', margin: 0 }}>
          This is a local URL — Zapier cannot reach it. Run <code>./start-project</code> so ngrok sets <code>PUBLIC_API_URL</code>, then refresh.
        </p>
      )}

      <CodePanel
        file="body.json"
        lang="JSON"
        lines={ZAPIER_SAMPLE.split('\n').map((l) => {
          const m = l.match(/^(\s*)"([^"]+)":\s*(.*)$/);
          return m ? <>{m[1]}{key(`"${m[2]}"`)}: {str(m[3])}</> : <>{l}</>;
        })}
        copyText={ZAPIER_SAMPLE}
        onCopy={copyText}
      />

      <Details label="Shopify field names, headers, purchase webhooks & responses">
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
          <li>You <strong>can</strong> map Shopify <strong>Tags</strong> → key <code>tags</code> (string or list is accepted).</li>
          <li>Success must return JSON with <code>success: true</code> and <code>contact_id</code>.</li>
          <li>Tags and drip automation on the API key still apply in addition to Shopify tags.</li>
        </ul>
      </div>


      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Headers (required)</h3>
      <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
        In Zapier, add two header rows. The header <strong>name</strong> for auth must be <code>Authorization</code>.
        The value is <code>Bearer</code> + space + your full API key.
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

      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Shopify → Data field mapping</h3>
      <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
        Payload Type: <strong>json</strong>. Add <strong>only</strong> these rows:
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
            <tr><td><code>email</code></td><td>Shopify <strong>Email</strong> (required)</td></tr>
            <tr><td><code>first_name</code></td><td>Shopify <strong>First Name</strong></td></tr>
            <tr><td><code>last_name</code></td><td>Shopify <strong>Last Name</strong></td></tr>
            <tr><td><code>subscribe</code></td><td>Type literal <code>true</code></td></tr>
            <tr><td><code>gdpr_consent</code></td><td>Type literal <code>true</code> (if GDPR enforced)</td></tr>
            <tr><td><code>source</code></td><td>Type literal <code>shopify</code></td></tr>
            <tr><td><code>tags</code></td><td>Shopify <strong>Tags</strong> (optional)</td></tr>
          </tbody>
        </table>
      </div>

      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Sample JSON payload</h3>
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

      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Zapier steps</h3>
      <ol style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.7, paddingLeft: 20, marginTop: 0 }}>
        <li>Trigger: Shopify <strong>New Customer</strong> (or another app event).</li>
        <li>Action: <strong>Webhooks by Zapier → POST</strong>.</li>
        <li>URL: copy the endpoint above. Payload Type: <strong>json</strong>.</li>
        <li>Add both required headers.</li>
        <li>Map only the Data keys above — one key/value row each.</li>
        <li>Test step: Data out must be JSON with <code>{`"success": true`}</code> and a <code>contact_id</code>.</li>
        <li>Publish the Zap, then check <strong>Contacts</strong>.</li>
      </ol>

      <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '28px 0' }} />

      <h2 style={{ fontSize: 16, marginTop: 0 }}>Purchase / revenue webhooks</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.6 }}>
        Send order events from Shopify, WooCommerce, or any store via Zapier. Each purchase is attributed to the
        contact&apos;s <strong>last campaign email click within 7 days</strong> and appears as revenue on that campaign&apos;s report.
      </p>

      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Purchases endpoint</h3>
      <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
        <code style={{ display: 'block', wordBreak: 'break-all', marginBottom: 8 }}>{publicPurchasesUrl}</code>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => copyText(publicPurchasesUrl)}>
          <FaCopy /> Copy URL
        </button>
      </div>

      <h3 style={{ fontSize: 14, marginBottom: 8 }}>Sample purchase payload</h3>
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
  "amount": 49.99,
  "currency": "USD",
  "order_id": "ORD-1001",
  "source": "shopify"
}`}
      </pre>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        onClick={() => copyText(`{
  "email": "customer@example.com",
  "amount": 49.99,
  "currency": "USD",
  "order_id": "ORD-1001",
  "source": "shopify"
}`)}
      >
        <FaCopy /> Copy sample
      </button>
      </Details>
    </div>
  );

  const renderLimitsPanel = () => (
    <div>
      {!rateStats ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading usage…</p>
      ) : (
        <>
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
          <h3 style={{ fontSize: 14 }}>Recent blocks</h3>
          <ul>
            {blocks.slice(0, 10).map((b) => (
              <li key={b.id}>{b.blocked_value} — {b.block_reason} — {new Date(b.blocked_at).toLocaleString()}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );

  const renderAiPanel = () => {
    if (connectStep === 2) {
      return (
        <div>
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Approve access</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.6 }}>
            The first time your AI app uses the server it opens a SwiftCampaign page asking you to sign in
            and approve the connection. That approval is tied to <strong>your</strong> account: the assistant
            can only reach workspaces you belong to, with the same permissions you have there.
          </p>
          <ul style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7, paddingLeft: 18 }}>
            <li>Reading contacts, campaigns and reports never changes anything.</li>
            <li>Adding contacts and creating campaigns respect your plan limits.</li>
            <li>Sending a campaign always requires an explicit confirmation in the chat.</li>
            <li>Revoke access at any time from your AI app's connector settings; the token stops working immediately.</li>
          </ul>
        </div>
      );
    }

    const local = mcpUrl.includes('localhost') || mcpUrl.includes('127.0.0.1');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h2 style={{ fontSize: 16, margin: 0 }}>Server address</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '4px 0 0' }}>Add it as a custom connector — no client ID or secret needed.</p>
        </div>
        <div className="iaddr">
          <FaGlobe style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <code>{mcpUrl}</code>
          <button type="button" className="icode__btn" onClick={() => copyText(mcpUrl)}><FaCopy /> Copy</button>
        </div>
        {local && (
          <p style={{ fontSize: 13, color: 'var(--danger, #dc2626)', margin: 0 }}>
            This is a local address — hosted AI apps cannot reach it. Run <code>./start-project</code> so ngrok
            sets <code>PUBLIC_API_URL</code>, then refresh this page.
          </p>
        )}
        <div className="ichips">
          <span className="ichip">Claude · Settings → Connectors</span>
          <span className="ichip">ChatGPT · Settings → Connectors</span>
          <span className="ichip">Cursor / VS Code · MCP → http</span>
        </div>
        <Details label="Step-by-step for each app & example questions">
          <table className="camp-table" style={{ width: '100%', margin: '0 0 12px' }}>
            <tbody>
              <tr><td>Claude (web / desktop)</td><td>Settings → Connectors → <strong>Add custom connector</strong> → paste the address.</td></tr>
              <tr><td>ChatGPT</td><td>Settings → Connectors → <strong>Create</strong> → MCP server URL → paste the address, authentication <strong>OAuth</strong>.</td></tr>
              <tr><td>Cursor / VS Code</td><td>Add an MCP server of type <strong>http</strong> with this URL; the editor opens the sign-in page on first use.</td></tr>
            </tbody>
          </table>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
            Ask things like <em>“how did last week's campaign do?”</em>, <em>“add jane@example.com with the tag Webinar”</em>,
            or <em>“draft a campaign announcing the spring sale”</em>.
          </p>
        </Details>
      </div>
    );
  };

  const renderWizardNav = () => {
    if (!pathDef || !connectStep) return null;
    const atFirst = connectStep === 1;
    const lastStep = pathDef.steps[pathDef.steps.length - 1].n;
    const atLast = connectStep === lastStep;
    const hasMapping = connectPath !== 'ai';
    return (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 24, alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => (atFirst ? goHub() : goPath(connectPath, connectStep - 1))}
        >
          Back
        </button>
        {connectStep === 2 && hasMapping && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => goPath(connectPath, 3)}>
            Skip mapping
          </button>
        )}
        {!atLast ? (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => goPath(connectPath, connectStep + 1)}>
            Continue
          </button>
        ) : (
          <button type="button" className="btn btn--primary btn--sm" onClick={goHub}>
            Done
          </button>
        )}
      </div>
    );
  };

  if (loading) {
    return <p style={{ color: 'var(--text-muted)' }}>Loading…</p>;
  }

  // Wizard
  if (pathDef && connectStep) {
    return (
      <div>
        {error && <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>}

        <div className="camp-card-full" style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {pathDef.label}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
            {pathDef.steps.map((s) => {
              const active = s.n === connectStep;
              const done = s.n < connectStep;
              return (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => goPath(connectPath, s.n)}
                  className={`btn btn--sm ${active ? 'btn--primary' : 'btn--secondary'}`}
                  style={{
                    opacity: active || done ? 1 : 0.7,
                    background: active ? undefined : 'transparent',
                  }}
                >
                  {s.n}. {s.label}
                </button>
              );
            })}
          </div>

          {/* The AI path owns its own steps end to end. Branching once (rather
              than adding a !== 'ai' guard per line) keeps the API-key/mapping
              steps, which only apply to form and Zapier, from leaking into it. */}
          {connectPath === 'ai' ? renderAiPanel() : (
            <>
              {connectStep === 1 && renderKeysPanel({
                intro: connectPath === 'form'
                  ? 'Each website form connection uses an API key. Copy the full key once — it is only shown at creation.'
                  : 'Zapier and custom webhooks authenticate with an API key. Copy the full key once — it is only shown at creation.',
              })}
              {connectStep === 2 && renderMappingPanel()}
              {connectStep === 3 && connectPath === 'form' && renderEmbedPanel()}
              {connectStep === 3 && connectPath === 'zapier' && renderZapierPanel()}
            </>
          )}

          {renderWizardNav()}
        </div>
      </div>
    );
  }

  // Hub
  return (
    <div>
      {error && <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, marginBottom: 24 }}>
        {[
          { path: 'form', Icon: FaGlobe, title: 'Website form', blurb: CONNECT_PATHS.form.blurb },
          { path: 'zapier', Icon: FaPlug, title: 'Zapier / API', blurb: CONNECT_PATHS.zapier.blurb },
          { path: 'ai', Icon: FaRobot, title: 'AI assistant (MCP)', blurb: CONNECT_PATHS.ai.blurb },
        ].map(({ path, Icon, title, blurb }) => (
          <button
            key={path}
            type="button"
            onClick={() => goPath(path, 1)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              textAlign: 'left',
              cursor: 'pointer',
              border: '1px solid var(--border)',
              borderRadius: 12,
              background: 'var(--bg-surface)',
              boxShadow: 'var(--shadow-glass-md, none)',
              padding: 24,
              width: '100%',
              font: 'inherit',
              color: 'inherit',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 44,
                height: 44,
                borderRadius: 10,
                background: 'var(--bg-subtle, rgba(0,0,0,0.04))',
                marginBottom: 16,
                flexShrink: 0,
              }}
              aria-hidden
            >
              <Icon style={{ fontSize: 20, opacity: 0.9 }} />
            </span>
            <div style={{ fontSize: 16, fontWeight: 650, marginBottom: 8, lineHeight: 1.3 }}>
              {title}
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              {blurb}
            </p>
            <span style={{ display: 'block', marginTop: 16, fontSize: 13, fontWeight: 600 }}>
              Start setup →
            </span>
          </button>
        ))}
      </div>

      <div className="camp-card-full" style={{ marginBottom: 16 }}>
        {renderKeysPanel({ title: 'Manage keys', intro: 'Keys are shared across website forms and Zapier. Create one here or inside a setup path.' })}
      </div>

      <div className="camp-card-full">
        <button
          type="button"
          onClick={() => setLimitsOpen((o) => !o)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            background: 'none',
            border: 0,
            padding: 0,
            cursor: 'pointer',
            color: 'inherit',
            textAlign: 'left',
          }}
        >
          <FaChartBar style={{ opacity: 0.75 }} />
          <h2 style={{ fontSize: 16, margin: 0 }}>Usage &amp; limits</h2>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>(last 30 days)</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 'auto' }}>{limitsOpen ? 'Hide' : 'Show'}</span>
        </button>
        {limitsOpen && (
          <div style={{ marginTop: 16 }}>
            {renderLimitsPanel()}
          </div>
        )}
      </div>
    </div>
  );
}
