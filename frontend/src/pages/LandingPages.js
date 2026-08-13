import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { FaPlus, FaExternalLinkAlt, FaCopy, FaEdit, FaTrash, FaArrowLeft, FaCheck, FaSpinner } from 'react-icons/fa';
import Layout from '../components/Layout';
import WorkspaceSelect from '../components/WorkspaceSelect';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

const DOMAIN_STATUS = {
  none: { text: 'Not configured', color: '#94a3b8' },
  pending_dns: { text: 'Waiting for DNS', color: '#f59e0b' },
  pending_ssl: { text: 'Provisioning SSL…', color: '#f59e0b' },
  active: { text: 'Active', color: '#22c55e' },
  error: { text: 'Error', color: '#ef4444' },
};

function Spinner({ size = 14, label }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <FaSpinner className="animate-spin" size={size} aria-hidden />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

const CREATE_STEPS = [
  { id: 1, label: 'Host type' },
  { id: 2, label: 'URL' },
  { id: 3, label: 'Design' },
];

const HOSTING_STEPS = [
  { id: 1, label: 'Host type' },
  { id: 2, label: 'URL' },
];

function Stepper({ steps, current }) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
      {steps.map((s) => {
        const active = s.id === current;
        const done = s.id < current;
        return (
          <div
            key={s.id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              background: active ? 'var(--accent, #2563eb)' : done ? 'var(--surface)' : 'transparent',
              color: active ? '#fff' : 'var(--text-muted)',
              border: `1px solid ${active ? 'var(--accent, #2563eb)' : 'var(--border)'}`,
            }}
          >
            <span style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              background: active ? 'rgba(255,255,255,0.25)' : done ? 'var(--accent, #2563eb)' : 'var(--border)',
              color: active || done ? '#fff' : 'var(--text-muted)',
            }}
            >
              {done ? <FaCheck size={10} /> : s.id}
            </span>
            {s.label}
          </div>
        );
      })}
    </div>
  );
}

function HostTypeCards({ hostType, onSelect, disabled }) {
  const cards = [
    {
      id: 'subdomain',
      title: 'SwiftCampaign subdomain',
      body: 'Host on a free *.pages subdomain. Fastest to set up — no DNS required.',
    },
    {
      id: 'custom',
      title: 'Custom domain',
      body: 'Use your own hostname (e.g. pages.yourbrand.com). Requires a CNAME record.',
    },
  ];

  return (
    <div
      className="lp-host-type-grid"
      role="radiogroup"
      aria-label="Landing page host type"
    >
      <style>{hostTypeCss}</style>
      {cards.map((card) => {
        const selected = hostType === card.id;
        return (
          <button
            key={card.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onSelect(card.id)}
            className={`lp-host-type-card${selected ? ' is-selected' : ''}`}
          >
            <span className="lp-host-type-card__radio" aria-hidden />
            <span className="lp-host-type-card__body">
              <span className="lp-host-type-card__title">{card.title}</span>
              <span className="lp-host-type-card__text">{card.body}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const hostTypeCss = `
.lp-host-type-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
}
.lp-host-type-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  text-align: left;
  padding: 18px 16px;
  border-radius: 14px;
  border: 1.5px solid var(--glass-border, rgba(15, 23, 42, 0.14));
  background: var(--bg-surface, #fff);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.lp-host-type-card:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent, #2563eb) 45%, var(--glass-border, #cbd5e1));
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
}
.lp-host-type-card.is-selected {
  border-color: var(--accent, #2563eb);
  background: color-mix(in srgb, var(--accent, #2563eb) 8%, var(--bg-surface, #fff));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent, #2563eb) 18%, transparent);
}
.lp-host-type-card:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}
.lp-host-type-card__radio {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin-top: 2px;
  border-radius: 999px;
  border: 2px solid var(--text-muted, #94a3b8);
  background: var(--bg-surface, #fff);
  box-sizing: border-box;
}
.lp-host-type-card.is-selected .lp-host-type-card__radio {
  border-color: var(--accent, #2563eb);
  background:
    radial-gradient(circle at center, var(--accent, #2563eb) 0 5px, transparent 6px),
    var(--bg-surface, #fff);
}
.lp-host-type-card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.lp-host-type-card__title {
  font-weight: 700;
  font-size: 15px;
  color: var(--text-primary);
  line-height: 1.3;
}
.lp-host-type-card__text {
  font-size: 13px;
  color: var(--text-muted);
  line-height: 1.5;
}
`;

export default function LandingPages() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();

  const [pages, setPages] = useState([]);
  const [starters, setStarters] = useState([]);
  const [baseUrl, setBaseUrl] = useState('');
  const [pagesScheme, setPagesScheme] = useState('https');
  const [hostSuffix, setHostSuffix] = useState('pages.swiftcampaign.net');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subdomainFieldError, setSubdomainFieldError] = useState('');
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [subdomainDraft, setSubdomainDraft] = useState('');
  const [customDomain, setCustomDomain] = useState(null);
  const [customDomainInput, setCustomDomainInput] = useState('');
  const [customDomainBusy, setCustomDomainBusy] = useState(false);
  const [savingSubdomain, setSavingSubdomain] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  // list | create | hosting
  const [mode, setMode] = useState('list');
  const [step, setStep] = useState(1);
  const [hostType, setHostType] = useState('subdomain');

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

  const previewBaseUrl = useMemo(() => {
    const sub = (subdomainDraft || '').trim();
    if (!sub || !hostSuffix) return baseUrl || '';
    return `${pagesScheme}://${sub}.${hostSuffix}`;
  }, [subdomainDraft, hostSuffix, pagesScheme, baseUrl]);

  const hostingConfirmedKey = `pages_hosting_confirmed_${workspaceId}`;

  const [hostingConfirmed, setHostingConfirmed] = useState(() => {
    try {
      return localStorage.getItem(`pages_hosting_confirmed_${workspaceId}`) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      setHostingConfirmed(localStorage.getItem(hostingConfirmedKey) === '1');
    } catch {
      setHostingConfirmed(false);
    }
  }, [hostingConfirmedKey]);

  const markHostingConfirmed = () => {
    try {
      localStorage.setItem(hostingConfirmedKey, '1');
    } catch {
      // ignore
    }
    setHostingConfirmed(true);
  };

  const customHostingActive = customDomain?.status === 'active' && !!customDomain?.custom_domain;

  // Only treat hosting as "chosen" after wizard confirmation, custom domain, or existing pages.
  const hostingIsSet = customHostingActive || hostingConfirmed || pages.length > 0;

  const liveBaseUrl = useMemo(() => {
    if (customHostingActive && customDomain?.public_base_url) {
      return customDomain.public_base_url;
    }
    if (!hostingIsSet) return '';
    return baseUrl || previewBaseUrl || '';
  }, [customHostingActive, customDomain, hostingIsSet, baseUrl, previewBaseUrl]);

  const hostingLabel = useMemo(() => {
    if (customHostingActive) {
      return customDomain.custom_domain;
    }
    if (!hostingIsSet) {
      return 'Not set up yet';
    }
    if (subdomainDraft) return `${subdomainDraft}.${hostSuffix}`;
    return 'Not configured';
  }, [customHostingActive, customDomain, hostingIsSet, subdomainDraft, hostSuffix]);

  const loadCustomDomain = async () => {
    try {
      const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/pages-domain`, { headers: headers() });
      setCustomDomain(r.data);
      setCustomDomainInput(r.data.custom_domain || '');
      return r.data;
    } catch {
      setCustomDomain(null);
      return null;
    }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages`, { headers: headers() });
      setPages(r.data.data || []);
      setStarters(r.data.starters || []);
      setSubdomainDraft(r.data.pages_subdomain || '');
      setBaseUrl(r.data.pages_base_url || '');
      setPagesScheme(r.data.pages_scheme || 'https');
      setHostSuffix(r.data.pages_host_suffix || 'pages.swiftcampaign.net');
      const cd = await loadCustomDomain();
      if (cd?.status === 'active') {
        setHostType('custom');
      } else {
        setHostType('subdomain');
      }
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load landing pages.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [workspaceId]);

  const openCreate = () => {
    setError('');
    setMessage('');
    setMode('create');
    setStep(1);
    // Always start with host-type choice — don't assume auto-allocated subdomain.
    setHostType(customHostingActive ? 'custom' : 'subdomain');
  };

  const openHosting = () => {
    setError('');
    setMessage('');
    setMode('hosting');
    setStep(1);
    setHostType(customHostingActive ? 'custom' : 'subdomain');
  };

  const backToList = () => {
    setMode('list');
    setStep(1);
    setError('');
    setSubdomainFieldError('');
    setMessage('');
  };

  const saveSubdomain = async () => {
    const sub = subdomainDraft.trim();
    if (!sub) {
      setSubdomainFieldError('Enter a subdomain.');
      return false;
    }
    if (demoMode) return false;
    setSavingSubdomain(true);
    setError('');
    setSubdomainFieldError('');
    try {
      const r = await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/pages-subdomain`,
        { pages_subdomain: sub },
        { headers: headers() },
      );
      setSubdomainDraft(r.data.pages_subdomain || sub);
      setBaseUrl(r.data.pages_base_url || `${pagesScheme}://${sub}.${hostSuffix}`);
      setMessage('Subdomain saved.');
      return true;
    } catch (e) {
      setSubdomainFieldError(e.response?.data?.message || 'Could not save subdomain.');
      return false;
    } finally {
      setSavingSubdomain(false);
    }
  };

  const createPage = async (starter) => {
    if (demoMode) return;
    const sub = subdomainDraft.trim();
    if (!sub) {
      setError('A pages subdomain is required before creating a page.');
      return;
    }
    setCreating(true);
    setError('');
    setMessage('');
    try {
      const r = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/landing-pages`,
        { starter, pages_subdomain: sub },
        { headers: headers() },
      );
      navigate(`/workspaces/${workspaceId}/pages/${r.data.id}/edit`);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not create page.');
    } finally {
      setCreating(false);
    }
  };

  const removePage = async (page) => {
    if (demoMode) return;
    if (!window.confirm(`Delete “${page.name}”?`)) return;
    try {
      await axios.delete(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${page.id}`, { headers: headers() });
      setPages((prev) => prev.filter((p) => p.id !== page.id));
    } catch (e) {
      setError(e.response?.data?.message || 'Could not delete page.');
    }
  };

  const copy = (text) => {
    navigator.clipboard.writeText(text).then(() => setMessage('Link copied.')).catch(() => {});
  };

  const saveCustomDomain = async (e) => {
    e?.preventDefault?.();
    if (demoMode) return;

    if (!customDomainInput.trim()) {
      setError('Enter a custom domain.');
      return;
    }
    if (!subdomainDraft.trim()) {
      setError('Set a platform subdomain first (CNAME target), then add your custom domain.');
      return;
    }

    setCustomDomainBusy(true);
    setError('');
    setMessage('');
    try {
      const subRes = await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/pages-subdomain`,
        { pages_subdomain: subdomainDraft.trim() },
        { headers: headers() },
      );
      if (subRes.data?.pages_subdomain) {
        setSubdomainDraft(subRes.data.pages_subdomain);
        setBaseUrl(subRes.data.pages_base_url || baseUrl);
      }

      const r = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/pages-domain`,
        { domain: customDomainInput.trim() },
        { headers: headers() },
      );
      setCustomDomain(r.data);
      setMessage('Custom domain saved. Add the CNAME record, then check status.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save custom domain.');
    } finally {
      setCustomDomainBusy(false);
    }
  };

  const checkCustomDomain = async () => {
    if (demoMode) return;
    setCheckingStatus(true);
    setCustomDomainBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/pages-domain/check`,
        {},
        { headers: headers() },
      );
      setCustomDomain(r.data);
      if (r.data.status === 'active') {
        setMessage(r.data.already_active
          ? 'Custom domain is already active — DNS looks good.'
          : (r.data.ssl_skipped
            ? 'DNS verified. Domain is active (SSL skipped in this environment).'
            : 'Custom domain is active.'));
        await load();
      } else if (r.data.status === 'pending_ssl') {
        setMessage(r.data.ssl_in_progress
          ? 'SSL is still provisioning — hang tight, or continue designing on your subdomain.'
          : 'DNS verified. SSL is provisioning in the background — you can continue designing on your subdomain now.');
      } else {
        setMessage(r.data.dns_check?.check_message || r.data.error || 'CNAME not verified yet. Add the DNS record, wait a few minutes, then check again — or continue on your subdomain.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not check custom domain.');
    } finally {
      setCustomDomainBusy(false);
      setCheckingStatus(false);
    }
  };

  // Poll while SSL is provisioning so the badge flips to Active without a manual refresh.
  useEffect(() => {
    if (hostType !== 'custom' || customDomain?.status !== 'pending_ssl') return undefined;
    const id = setInterval(async () => {
      try {
        const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/pages-domain`, { headers: headers() });
        setCustomDomain(r.data);
        if (r.data.status === 'active') {
          setMessage('Custom domain is active.');
        } else if (r.data.status === 'error') {
          setError(r.data.error || 'SSL provisioning failed.');
        }
      } catch {
        // ignore transient poll errors
      }
    }, 5000);
    return () => clearInterval(id);
  }, [hostType, customDomain?.status, workspaceId]);

  const removeCustomDomain = async () => {
    if (demoMode) return;
    if (!window.confirm('Remove this custom domain?')) return;
    setCustomDomainBusy(true);
    setError('');
    try {
      const r = await axios.delete(`${API_BASE}/workspaces/${workspaceId}/pages-domain`, { headers: headers() });
      setCustomDomain(r.data);
      setCustomDomainInput('');
      setMessage('Custom domain removed.');
      setHostType('subdomain');
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove custom domain.');
    } finally {
      setCustomDomainBusy(false);
    }
  };

  const domainBadge = DOMAIN_STATUS[customDomain?.status] || DOMAIN_STATUS.none;
  const wizardSteps = mode === 'hosting' ? HOSTING_STEPS : CREATE_STEPS;
  const sslProvisioning = customDomain?.status === 'pending_ssl';
  const isBusy = customDomainBusy || savingSubdomain || creating || checkingStatus;

  const continueFromHostType = () => {
    setError('');
    setStep(2);
  };

  const continueFromUrl = async () => {
    setError('');
    setSubdomainFieldError('');
    if (hostType === 'subdomain') {
      const ok = await saveSubdomain();
      if (!ok) return;
      markHostingConfirmed();
      if (mode === 'hosting') {
        setMessage('Hosting updated.');
        backToList();
        await load();
        return;
      }
      setStep(3);
      return;
    }

    // Custom domain path — allow continuing while DNS/SSL is still pending.
    // Pages publish on the platform subdomain until custom domain becomes active.
    if (!subdomainDraft.trim()) {
      setError('Set a platform subdomain first (used until your custom domain is active).');
      return;
    }

    const ok = await saveSubdomain();
    if (!ok) return;

    const status = customDomain?.status;
    if (status === 'active') {
      markHostingConfirmed();
      if (mode === 'hosting') {
        setMessage('Custom domain hosting is active.');
        backToList();
        await load();
        return;
      }
      setStep(3);
      return;
    }

    if (!customDomain?.custom_domain) {
      setError('Add your custom domain first, or switch to SwiftCampaign subdomain.');
      return;
    }

    markHostingConfirmed();
    if (mode === 'hosting') {
      setMessage(
        status === 'pending_ssl'
          ? 'SSL is still provisioning. Your subdomain host is saved; custom domain will take over when Active.'
          : 'Domain saved. Finish DNS/SSL when ready — subdomain hosting is saved for now.',
      );
      backToList();
      await load();
      return;
    }

    setMessage(
      status === 'pending_ssl'
        ? 'Continuing on your subdomain while SSL finishes. Custom domain will apply when Active.'
        : 'Continuing on your subdomain. Complete DNS + Check status anytime under Change hosting.',
    );
    setStep(3);
  };

  const useSubdomainForNow = async () => {
    setHostType('subdomain');
    setError('');
    setMessage('Using SwiftCampaign subdomain for now. You can add a custom domain later via Change hosting.');
    if (!subdomainDraft.trim()) {
      setSubdomainFieldError('Enter a subdomain.');
      return;
    }
    const ok = await saveSubdomain();
    if (!ok) return;
    markHostingConfirmed();
    if (mode === 'hosting') {
      backToList();
      await load();
      return;
    }
    setStep(3);
  };

  const panelStyle = {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  };

  const renderUrlStep = () => {
    if (hostType === 'subdomain') {
      return (
        <div>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Choose your subdomain</div>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
            Pick the URL customers will see. You can change it later.
            {subdomainDraft ? (
              <> A suggestion from your workspace name is pre-filled — edit it if you want.</>
            ) : null}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="form-input"
              style={{
                maxWidth: 220,
                borderColor: subdomainFieldError ? '#dc2626' : undefined,
              }}
              value={subdomainDraft}
              disabled={demoMode || savingSubdomain}
              aria-invalid={Boolean(subdomainFieldError)}
              onChange={(e) => {
                setSubdomainDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                if (subdomainFieldError) setSubdomainFieldError('');
              }}
              placeholder="your-brand"
            />
            <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>.{hostSuffix}</span>
          </div>
          {subdomainFieldError ? (
            <p style={{ margin: '8px 0 0', fontSize: 13, fontWeight: 600, color: '#dc2626' }} role="alert">
              {subdomainFieldError}
            </p>
          ) : null}
          {previewBaseUrl ? (
            <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-muted)' }}>
              Preview: <code>{previewBaseUrl}</code>
            </div>
          ) : null}
          {pagesScheme === 'http' ? (
            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              Published pages are served by the API host (Laravel), not the React dev server on :3000.
            </p>
          ) : null}
        </div>
      );
    }

    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
          <div style={{ fontWeight: 600 }}>Connect your domain</div>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 999,
              background: `${domainBadge.color}22`,
              color: domainBadge.color,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {(sslProvisioning || checkingStatus) ? <FaSpinner className="animate-spin" size={11} aria-hidden /> : null}
            {checkingStatus ? 'Checking…' : domainBadge.text}
          </span>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
          Point a CNAME at your workspace subdomain
          {subdomainDraft ? (
            <> (<code>{subdomainDraft}.{hostSuffix.replace(/:\d+$/, '')}</code>)</>
          ) : null}
          , then verify. A platform subdomain is kept automatically as the CNAME target.
        </p>
        {sslProvisioning ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'color-mix(in srgb, #f59e0b 12%, var(--surface))',
              border: '1px solid color-mix(in srgb, #f59e0b 35%, var(--border))',
              fontSize: 13,
              color: 'var(--text-primary)',
            }}
          >
            <FaSpinner className="animate-spin" size={16} style={{ color: '#f59e0b', flexShrink: 0 }} aria-hidden />
            <span>Provisioning SSL certificate… This can take a minute. You can continue designing on your subdomain.</span>
          </div>
        ) : null}
        {!subdomainDraft.trim() ? (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Platform subdomain (CNAME target)</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="form-input"
                style={{
                  maxWidth: 220,
                  borderColor: subdomainFieldError ? '#dc2626' : undefined,
                }}
                value={subdomainDraft}
                disabled={demoMode}
                aria-invalid={Boolean(subdomainFieldError)}
                onChange={(e) => {
                  setSubdomainDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                  if (subdomainFieldError) setSubdomainFieldError('');
                }}
                placeholder="your-brand"
              />
              <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>.{hostSuffix}</span>
            </div>
            {subdomainFieldError ? (
              <p style={{ margin: '8px 0 0', fontSize: 13, fontWeight: 600, color: '#dc2626' }} role="alert">
                {subdomainFieldError}
              </p>
            ) : (
              <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                Needed once so DNS can point at SwiftCampaign.
              </p>
            )}
          </div>
        ) : null}
        <form onSubmit={saveCustomDomain} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            style={{ maxWidth: 320 }}
            value={customDomainInput}
            disabled={demoMode || customDomainBusy}
            onChange={(e) => setCustomDomainInput(e.target.value.toLowerCase().trim())}
            placeholder="pages.yourbrand.com"
          />
          <button type="submit" className="btn btn-primary" disabled={demoMode || customDomainBusy || !customDomainInput.trim()}>
            {customDomainBusy && !checkingStatus
              ? <Spinner label={customDomain?.custom_domain ? 'Updating…' : 'Saving…'} />
              : (customDomain?.custom_domain ? 'Update domain' : 'Add domain')}
          </button>
          {customDomain?.custom_domain ? (
            <>
              <button type="button" className="btn btn-secondary" disabled={demoMode || customDomainBusy} onClick={checkCustomDomain}>
                {checkingStatus ? <Spinner label="Checking…" /> : 'Check status'}
              </button>
              <button type="button" className="btn btn-secondary" disabled={demoMode || customDomainBusy} onClick={removeCustomDomain}>
                {customDomainBusy && !checkingStatus ? <Spinner label="Removing…" /> : 'Remove'}
              </button>
            </>
          ) : null}
        </form>
        {customDomain?.dns_records?.length > 0 ? (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>DNS record</div>
            <div className="table-wrap">
              <table className="camp-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Name / Host</th>
                    <th>Value</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {customDomain.dns_records.map((row, i) => (
                    <tr key={i} className="camp-row">
                      <td className="camp-cell"><code>{row.type}</code></td>
                      <td className="camp-cell" style={{ wordBreak: 'break-all', cursor: 'pointer' }} onClick={() => copy(row.name)} title="Click to copy">
                        {row.name}
                      </td>
                      <td className="camp-cell" style={{ wordBreak: 'break-all', cursor: 'pointer' }} onClick={() => copy(row.value)} title="Click to copy">
                        {row.value}
                      </td>
                      <td className="camp-cell" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        {customDomain?.error ? (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: '#ef4444' }}>{customDomain.error}</p>
        ) : null}
        {customDomain?.status === 'active' && customDomain?.public_base_url ? (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Live base URL: <code>{customDomain.public_base_url}</code>
          </p>
        ) : customDomain?.custom_domain ? (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Until this domain is <strong>Active</strong>, published pages use your platform subdomain
            {subdomainDraft ? <> (<code>{pagesScheme}://{subdomainDraft}.{hostSuffix}</code>)</> : null}.
            You can continue to design now.
          </p>
        ) : null}
        {customDomain?.status && customDomain.status !== 'active' && customDomain.status !== 'none' ? (
          <div style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-secondary btn--sm" disabled={demoMode || !subdomainDraft.trim()} onClick={useSubdomainForNow}>
              Skip custom domain — use subdomain
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderWizard = () => (
    <section style={panelStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <button type="button" className="btn btn-secondary btn--sm" onClick={backToList}>
          <FaArrowLeft /> Back to pages
        </button>
        <div style={{ fontWeight: 600 }}>{mode === 'hosting' ? 'Change hosting' : 'Create page'}</div>
      </div>

      <Stepper steps={wizardSteps} current={step} />

      {step === 1 && (
        <>
          <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--text-muted)' }}>
            Where should this workspace host its landing pages?
          </p>
          <HostTypeCards hostType={hostType} onSelect={setHostType} disabled={demoMode} />
          <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={continueFromHostType} disabled={!hostType}>
              Continue
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          {renderUrlStep()}
          <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={demoMode || isBusy}
              onClick={continueFromUrl}
            >
              {savingSubdomain
                ? <Spinner label="Saving…" />
                : mode === 'hosting'
                  ? 'Save hosting'
                  : hostType === 'custom' && customDomain?.status && customDomain.status !== 'active'
                    ? 'Continue to design'
                    : 'Continue'}
            </button>
          </div>
        </>
      )}

      {step === 3 && mode === 'create' && (
        <>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Pick a starter</div>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
            We’ll create a draft page and open the designer. Hosting:
            {' '}
            <code>{liveBaseUrl || previewBaseUrl || hostingLabel}</code>
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {(starters.length ? starters : [
              { key: 'join', name: 'Join the list' },
              { key: 'waitlist', name: 'Lead magnet / waitlist' },
            ]).map((s) => (
              <button
                key={s.key}
                type="button"
                className="btn btn-primary"
                disabled={demoMode || creating || !subdomainDraft.trim()}
                onClick={() => createPage(s.key)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                {creating ? <Spinner label="Creating…" /> : <><FaPlus /> {s.name}</>}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(2)}>
              Back
            </button>
          </div>
        </>
      )}
    </section>
  );

  return (
    <Layout title="Landing pages">
      <div style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>Landing pages</h1>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
              Hosted signup pages — pick a subdomain or custom domain, then design.
            </p>
          </div>
          <WorkspaceSelect
            workspaceId={workspaceId}
            onSelect={(ws) => navigate(`/workspaces/${ws.id}/pages`)}
          />
        </div>

        {error ? <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div> : null}
        {message ? <div className="alert alert-success" style={{ marginBottom: 16 }}>{message}</div> : null}

        {mode !== 'list' ? renderWizard() : (
          <>
            <section style={panelStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>Hosting</div>
                  {hostingIsSet ? (
                    <>
                      <div style={{ fontWeight: 600 }}>{hostingLabel}</div>
                      {liveBaseUrl ? (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                          <code>{liveBaseUrl}</code>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <div style={{ fontWeight: 600 }}>Not set up yet</div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, maxWidth: 420, lineHeight: 1.5 }}>
                        Create a page and choose a <strong>SwiftCampaign subdomain</strong> or your own <strong>custom domain</strong> first — then design.
                      </div>
                    </>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {hostingIsSet ? (
                    <button type="button" className="btn btn-secondary" disabled={demoMode} onClick={openHosting}>
                      Change hosting
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-primary" disabled={demoMode} onClick={openCreate}>
                    <FaPlus /> Create page
                  </button>
                </div>
              </div>
            </section>

            {loading ? (
              <p style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <FaSpinner className="animate-spin" aria-hidden /> Loading pages…
              </p>
            ) : pages.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>
                No landing pages yet. Click <strong>Create page</strong> — you’ll pick subdomain or custom domain, then a starter design.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {pages.map((page) => (
                  <div
                    key={page.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      padding: 14,
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      background: 'var(--surface)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{page.name}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                        /{page.slug}
                        {' · '}
                        <span style={{
                          color: page.status === 'published' ? 'var(--success, #15803d)' : 'var(--text-muted)',
                          textTransform: 'capitalize',
                        }}
                        >
                          {page.status}
                        </span>
                      </div>
                      {page.public_url && page.status === 'published' ? (
                        <div style={{ fontSize: 12, marginTop: 6, color: 'var(--text-muted)' }}>{page.public_url}</div>
                      ) : null}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {page.public_url && page.status === 'published' ? (
                        <>
                          <button type="button" className="btn btn-secondary" onClick={() => copy(page.public_url)} title="Copy link">
                            <FaCopy />
                          </button>
                          <a className="btn btn-secondary" href={page.public_url} target="_blank" rel="noopener noreferrer" title="Open">
                            <FaExternalLinkAlt />
                          </a>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => navigate(`/workspaces/${workspaceId}/pages/${page.id}/edit`)}
                      >
                        <FaEdit /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={demoMode}
                        onClick={() => removePage(page)}
                        title="Delete"
                      >
                        <FaTrash />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {demoMode ? (
          <p style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
            Demo mode is read-only — landing page edits are disabled.
          </p>
        ) : null}
      </div>
    </Layout>
  );
}
