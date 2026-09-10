import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { API_BASE as API } from '../config';
import { useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import { FaShieldAlt, FaProjectDiagram, FaArrowLeft, FaPlus } from 'react-icons/fa';
import AutomationsPanel from '../components/automations/AutomationsPanel';
import IntegrationsConnectPanel, { resolveConnectNav } from '../components/IntegrationsConnectPanel';
import FlowStrip from '../components/integrations/FlowStrip';
import { FLOWS } from '../components/integrations/flows';

const ALL_TABS = {
  automations: { id: 'automations', label: 'Automations', icon: FaProjectDiagram },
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
    tabIds: ['automations'],
    defaultTab: 'automations',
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
      return { sectionId: 'automate', tabId: 'automations' };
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
  const flowPath = sectionId === 'connect' ? resolveConnectNav(searchParams).connectPath : null;
  // Automations: the Create button lives in the page header; it opens the panel's chooser.
  const [autoOpen, setAutoOpen] = useState(false);
  const autoCreateRef = useRef(null);

  const setTab = (nextTabId) => {
    const allowed = section.tabIds.includes(nextTabId) ? nextTabId : section.defaultTab;
    setSearchParams({ section: sectionId, tab: allowed }, { replace: true });
  };

  const [loading, setLoading] = useState(sectionId !== 'connect');
  const [error, setError] = useState('');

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
      automations: async () => {},
      gdpr: loadGdpr,
    };
    (loaders[tab] || (async () => {}))()
      .catch((e) => setError(e.response?.data?.message || e.response?.data?.error || 'Failed to load'))
      .finally(() => setLoading(false));
  }, [workspaceId, tab, sectionId, auth]);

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
      {sectionId === 'automate' ? (
        // No title card here: the Create button is the whole header.
        !autoOpen && !demoMode && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => autoCreateRef.current?.()}>
              <FaPlus style={{ marginRight: 6 }} /> Create automation
            </button>
          </div>
        )
      ) : (
      <div className="camp-card-full" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>{section.title}</h1>
          {/* Stays put across the wizard's steps: it belongs to the page, not the step form. */}
          {flowPath && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setSearchParams({ section: 'connect' }, { replace: true })}
            >
              <FaArrowLeft style={{ marginRight: 6 }} /> All connection options
            </button>
          )}
        </div>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
          {section.description}
        </p>
        {/* How the chosen path works. Lives here, not in the panel, so the
            panel's per-step reload never remounts it: it plays once when a
            path is opened and again only on hover. */}
        {sectionId === 'connect' && flowPath && (
          <div style={{ marginTop: 20 }}>
            <FlowStrip steps={FLOWS[flowPath]} playKey={flowPath} />
          </div>
        )}
      </div>
      )}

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

      {!loading && tab === 'automations' && (
        <AutomationsPanel workspaceId={workspaceId} auth={auth} demoMode={demoMode} onOpenChange={setAutoOpen} createRef={autoCreateRef} />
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
