import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { FaPlus, FaExternalLinkAlt, FaCopy, FaEdit, FaTrash } from 'react-icons/fa';
import Layout from '../components/Layout';
import WorkspaceSelect from '../components/WorkspaceSelect';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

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
  const [creating, setCreating] = useState(false);
  const [subdomainDraft, setSubdomainDraft] = useState('');
  const [message, setMessage] = useState('');
  const [customDomain, setCustomDomain] = useState(null);
  const [customDomainInput, setCustomDomainInput] = useState('');
  const [customDomainBusy, setCustomDomainBusy] = useState(false);

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

  const previewBaseUrl = useMemo(() => {
    const sub = (subdomainDraft || '').trim();
    if (!sub || !hostSuffix) return baseUrl || '';
    return `${pagesScheme}://${sub}.${hostSuffix}`;
  }, [subdomainDraft, hostSuffix, pagesScheme, baseUrl]);

  const loadCustomDomain = async () => {
    try {
      const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/pages-domain`, { headers: headers() });
      setCustomDomain(r.data);
      setCustomDomainInput(r.data.custom_domain || '');
    } catch {
      setCustomDomain(null);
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
      await loadCustomDomain();
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load landing pages.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [workspaceId]);

  const createPage = async (starter) => {
    if (demoMode) return;
    const sub = subdomainDraft.trim();
    if (!sub) {
      setError('Enter a subdomain first, then create a page.');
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

  const DOMAIN_STATUS = {
    none: { text: 'Not configured', color: '#94a3b8' },
    pending_dns: { text: 'Waiting for DNS', color: '#f59e0b' },
    pending_ssl: { text: 'Provisioning SSL…', color: '#f59e0b' },
    active: { text: 'Active', color: '#22c55e' },
    error: { text: 'Error', color: '#ef4444' },
  };

  const saveCustomDomain = async (e) => {
    e.preventDefault();
    if (demoMode) return;
    setCustomDomainBusy(true);
    setError('');
    setMessage('');
    try {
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
        setMessage(r.data.ssl_skipped
          ? 'DNS verified. Domain is active (SSL skipped in this environment).'
          : 'Custom domain is active.');
        await load();
      } else if (r.data.status === 'pending_ssl') {
        setMessage('DNS verified. SSL certificate is being provisioned…');
      } else {
        setMessage(r.data.dns_check?.check_message || r.data.error || 'CNAME not verified yet. DNS can take a few minutes.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not check custom domain.');
    } finally {
      setCustomDomainBusy(false);
    }
  };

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
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove custom domain.');
    } finally {
      setCustomDomainBusy(false);
    }
  };

  const domainBadge = DOMAIN_STATUS[customDomain?.status] || DOMAIN_STATUS.none;


  return (
    <Layout title="Landing pages">
      <div style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>Landing pages</h1>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
              Hosted signup pages on your workspace subdomain — no Carrd/Framer needed.
            </p>
          </div>
          <WorkspaceSelect
            workspaceId={workspaceId}
            onSelect={(ws) => navigate(`/workspaces/${ws.id}/pages`)}
          />
        </div>

        {error ? <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div> : null}
        {message ? <div className="alert alert-success" style={{ marginBottom: 16 }}>{message}</div> : null}

        <section
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            marginBottom: 20,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Your pages subdomain</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="form-input"
              style={{ maxWidth: 220 }}
              value={subdomainDraft}
              disabled={demoMode || creating}
              onChange={(e) => setSubdomainDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="your-brand"
            />
            <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>.{hostSuffix}</span>
          </div>
          {previewBaseUrl ? (
            <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-muted)' }}>
              Base URL: <code>{previewBaseUrl}</code>
            </div>
          ) : null}
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
            Type a subdomain, then create a page below — it saves with the page.
          </p>
          {pagesScheme === 'http' ? (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              Published pages are served by the API host (Laravel), not the React dev server on :3000.
            </p>
          ) : null}
        </section>

        <section
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>Custom domain</div>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 999,
                background: `${domainBadge.color}22`,
                color: domainBadge.color,
              }}
            >
              {domainBadge.text}
            </span>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
            Serve published pages on your own hostname (e.g. pages.yourbrand.com). Point a CNAME at your workspace subdomain, then verify.
          </p>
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
              {customDomainBusy ? 'Saving…' : customDomain?.custom_domain ? 'Update domain' : 'Add domain'}
            </button>
            {customDomain?.custom_domain ? (
              <>
                <button type="button" className="btn btn-secondary" disabled={demoMode || customDomainBusy} onClick={checkCustomDomain}>
                  Check status
                </button>
                <button type="button" className="btn btn-secondary" disabled={demoMode || customDomainBusy} onClick={removeCustomDomain}>
                  Remove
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
                        <td
                          className="camp-cell"
                          style={{ wordBreak: 'break-all', cursor: 'pointer' }}
                          onClick={() => copy(row.name)}
                          title="Click to copy"
                        >
                          {row.name}
                        </td>
                        <td
                          className="camp-cell"
                          style={{ wordBreak: 'break-all', cursor: 'pointer' }}
                          onClick={() => copy(row.value)}
                          title="Click to copy"
                        >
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
          ) : null}
        </section>

        <section style={{ marginBottom: 24 }}>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>Create from a starter</div>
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
                <FaPlus /> {creating ? 'Creating…' : s.name}
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
        ) : pages.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No landing pages yet. Enter a subdomain and create one from a starter above.</p>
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
                    }}>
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
        {demoMode ? (
          <p style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
            Demo mode is read-only — landing page edits are disabled.
          </p>
        ) : null}
      </div>
    </Layout>
  );
}
