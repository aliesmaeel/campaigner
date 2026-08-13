import React, { useState, useEffect, useCallback, useRef } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import { isDemoMode, getDemoWorkspace } from '../utils/authToken';

const STATUS_LABELS = {
  not_started: { text: 'Not started', color: '#94a3b8' },
  pending: { text: 'Pending DNS verification', color: '#f59e0b' },
  success: { text: 'Verified', color: '#22c55e' },
  failed: { text: 'Failed', color: '#ef4444' },
  temporaryfailure: { text: 'Temporary failure', color: '#f59e0b' },
};

const CHECK_STATUS_STYLES = {
  verified: { label: 'OK', color: '#22c55e' },
  missing: { label: 'Missing', color: '#ef4444' },
  mismatch: { label: 'Mismatch', color: '#ef4444' },
  problem: { label: 'Problem', color: '#ef4444' },
  partial: { label: 'Partial', color: '#f59e0b' },
  unknown: { label: '—', color: '#94a3b8' },
};

const MX_ISSUE_STYLES = {
  ok: { label: 'OK', color: '#22c55e' },
  warning: { label: 'Warning', color: '#f59e0b' },
  problem: { label: 'Problem', color: '#ef4444' },
};

function checkSummaryColor(status) {
  if (status === 'verified' || status === 'ok') return '#22c55e';
  if (status === 'partial' || status === 'warning') return '#f59e0b';
  if (status === 'unknown') return '#94a3b8';
  return '#ef4444';
}

function DnsCheckBadge({ label, color, title }) {
  return (
    <span
      title={title}
      style={{
        fontSize: 12,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 999,
        background: `${color}22`,
        color,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

function DnsChecksSummary({ checks }) {
  if (!checks || Object.keys(checks).length === 0) return null;

  const items = [
    { key: 'domain', text: `Domain: ${checks.domain_ownership?.label || '—'}`, status: checks.domain_ownership?.status },
    { key: 'dkim', text: `DKIM: ${checks.dkim?.label || '—'}`, status: checks.dkim?.status },
    { key: 'spf', text: `SPF: ${checks.spf?.label || '—'}`, status: checks.spf?.status },
    { key: 'dmarc', text: `DMARC: ${checks.dmarc?.label || '—'}`, status: checks.dmarc?.status },
  ];

  return (
    <p style={{ marginTop: 12, fontSize: 13, lineHeight: 1.8, color: 'var(--text-muted)' }}>
      {items.map((item, i) => (
        <React.Fragment key={item.key}>
          {i > 0 && <span style={{ margin: '0 6px', color: 'var(--text-muted)' }}>·</span>}
          <span style={{ color: checkSummaryColor(item.status), fontWeight: 500 }}>{item.text}</span>
        </React.Fragment>
      ))}
    </p>
  );
}

function MxToolboxIssueRow({ issue }) {
  const style = MX_ISSUE_STYLES[issue.level] || MX_ISSUE_STYLES.warning;

  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
      <DnsCheckBadge label={style.label} color={style.color} title={issue.info || issue.name} />
      <div style={{ fontSize: 13, lineHeight: 1.5 }}>
        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{issue.name}</div>
        {issue.info && (
          <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{issue.info}</div>
        )}
        {issue.url && (
          <a href={issue.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: '#2563eb' }}>
            More info
          </a>
        )}
      </div>
    </div>
  );
}

function MxToolboxValidation({ mxtoolbox }) {
  if (!mxtoolbox?.enabled) return null;

  if (mxtoolbox.pending && !mxtoolbox.available) {
    return (
      <div className="camp-card" style={{ marginBottom: 20, borderLeft: '4px solid #3b82f6' }}>
        <h3 className="camp-card__title">MXToolbox validation</h3>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Checking… SuperTool results will appear shortly. Local DNS checks are still shown above.
        </p>
      </div>
    );
  }

  if (!mxtoolbox.available) {
    return (
      <div className="camp-card" style={{ marginBottom: 20, borderLeft: '4px solid #f59e0b' }}>
        <h3 className="camp-card__title">MXToolbox validation</h3>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          MXToolbox is configured but unavailable right now. Local DNS checks are still shown above.
        </p>
      </div>
    );
  }

  const sections = [
    { key: 'dmarc', title: 'DMARC', data: mxtoolbox.dmarc },
    { key: 'spf', title: 'SPF', data: mxtoolbox.spf },
  ];

  return (
    <div className="camp-card" style={{ marginBottom: 20 }}>
      <h3 className="camp-card__title">MXToolbox validation</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
        SuperTool results for deliverability issues such as duplicate DMARC records.
      </p>

      {sections.map((section) => (
        <div key={section.key} style={{ marginBottom: 16 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>{section.title}</h4>
          {(section.data?.issues || []).length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>No issues returned.</p>
          ) : (
            section.data.issues.map((issue, i) => (
              <MxToolboxIssueRow key={`${section.key}-${i}`} issue={issue} />
            ))
          )}
        </div>
      ))}

      {(mxtoolbox.dkim || []).length > 0 && (
        <div>
          <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>DKIM</h4>
          {mxtoolbox.dkim.map((entry) => (
            <div key={entry.selector} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                Selector: {entry.selector}
              </div>
              {(entry.issues || []).length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>No issues returned.</p>
              ) : (
                entry.issues.map((issue, i) => (
                  <MxToolboxIssueRow key={`${entry.selector}-${i}`} issue={issue} />
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const AUTH_STATUS_STYLES = {
  ok: { label: 'OK', color: '#22c55e' },
  warning: { label: 'Warning', color: '#f59e0b' },
  problem: { label: 'Problem', color: '#ef4444' },
  unknown: { label: 'Unknown', color: '#94a3b8' },
};

function scoreColor(score) {
  if (score >= 80) return '#22c55e';
  if (score >= 60) return '#f59e0b';
  return '#ef4444';
}

function DeliverabilityScoreTrend({ history }) {
  const points = Array.isArray(history) ? history : [];
  if (points.length === 0) {
    return <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>No score history yet. Daily snapshots appear after the first scheduled check.</p>;
  }

  const max = Math.max(...points.map((p) => p.value ?? p.score ?? 0), 1);

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Score trend (30 days)</div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 100, overflowX: 'auto', paddingBottom: 4 }}>
        {points.map((p) => {
          const value = p.value ?? p.score ?? 0;
          const h = Math.max(4, Math.round((value / max) * 100));
          const ts = p.timestamp || p.checked_at;
          return (
            <div
              key={ts || value}
              title={ts ? `${new Date(ts).toLocaleString()} — ${value}` : String(value)}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 28 }}
            >
              <div style={{
                width: 20,
                height: `${h}%`,
                minHeight: 4,
                background: 'var(--accent, #2563EB)',
                borderRadius: 4,
              }} />
              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4, whiteSpace: 'nowrap' }}>
                {ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DeliverabilityScoreWidget({ data }) {
  if (!data) return null;
  const latest = data.latest;
  if (!latest) {
    return (
      <div className="camp-card" style={{ marginBottom: 20 }}>
        <h3 className="camp-card__title">Sender health</h3>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          No deliverability snapshots yet. Scores are computed daily from SPF/DKIM/DMARC checks and bounce/complaint rates.
        </p>
      </div>
    );
  }

  const color = scoreColor(latest.score);
  const chips = [
    { key: 'SPF', status: latest.spf_status },
    { key: 'DKIM', status: latest.dkim_status },
    { key: 'DMARC', status: latest.dmarc_status },
  ];

  return (
    <div className="camp-card" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h3 className="camp-card__title" style={{ margin: 0 }}>Sender health</h3>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Domain: <strong style={{ color: 'var(--text-primary)' }}>{latest.domain}</strong>
            {latest.checked_at && (
              <> · Updated {new Date(latest.checked_at).toLocaleString()}</>
            )}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 36, fontWeight: 700, color, lineHeight: 1 }}>{latest.score}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>of 100</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
        {chips.map((chip) => {
          const style = AUTH_STATUS_STYLES[chip.status] || AUTH_STATUS_STYLES.unknown;
          return (
            <DnsCheckBadge
              key={chip.key}
              label={`${chip.key}: ${style.label}`}
              color={style.color}
            />
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginTop: 14, fontSize: 13, color: 'var(--text-muted)' }}>
        <span>Bounce rate: <strong style={{ color: 'var(--text-primary)' }}>{((latest.bounce_rate || 0) * 100).toFixed(2)}%</strong></span>
        <span>Complaint rate: <strong style={{ color: 'var(--text-primary)' }}>{((latest.complaint_rate || 0) * 100).toFixed(3)}%</strong></span>
      </div>

      <DeliverabilityScoreTrend history={data.history} />
    </div>
  );
}

function rowStatusTooltip(row) {
  const parts = [];
  if (row.check_message) parts.push(row.check_message);
  const mxIssue = (row.mxtoolbox_issues || []).find((issue) => issue.level === 'problem') || row.mxtoolbox_issues?.[0];
  if (mxIssue?.info) parts.push(mxIssue.info);
  return parts.length > 0 ? parts.join(' — ') : undefined;
}

export default function EmailSetup() {
  const demoMode = isDemoMode();
  const demoWorkspace = getDemoWorkspace();
  const [status, setStatus] = useState(null);
  const [domainInput, setDomainInput] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingSender, setSavingSender] = useState(false);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [deliverability, setDeliverability] = useState(null);

  const token = () => localStorage.getItem('token');
  const headers = useCallback(() => ({ Authorization: `Bearer ${token()}` }), []);

  const loadDeliverability = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/sending-domain/deliverability`, { headers: headers() });
      setDeliverability(res.data);
    } catch {
      setDeliverability(null);
    }
  }, [headers]);

  const loadStatus = useCallback(async (showRefreshSpinner = false) => {
    if (showRefreshSpinner) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_BASE}/sending-domain`, { headers: headers() });
      setStatus(res.data);
      if (res.data.domain) {
        setDomainInput((prev) => prev || res.data.domain);
      }
      setSenderName(res.data.ses_sender_name || '');
      setSenderEmail(res.data.ses_sender_email || '');
      await loadDeliverability();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load email setup status.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadDeliverability, headers]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const startVerification = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      const res = await axios.post(
        `${API_BASE}/sending-domain`,
        { domain: domainInput.trim() },
        { headers: headers() }
      );
      setStatus(res.data);
      setMsg('DNS records generated. Add them at your DNS provider, then click Check verification.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start domain verification.');
    } finally {
      setSubmitting(false);
    }
  };

  const saveDefaultSender = async (e) => {
    e.preventDefault();
    setSavingSender(true);
    setError(null);
    setMsg(null);
    try {
      const res = await axios.put(
        `${API_BASE}/sending-domain/sender`,
        { ses_sender_name: senderName, ses_sender_email: senderEmail },
        { headers: headers() }
      );
      setStatus(res.data);
      setMsg('Default sender saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save default sender.');
    } finally {
      setSavingSender(false);
    }
  };

  const badge = STATUS_LABELS[status?.verification_status] || STATUS_LABELS.not_started;

  const [copiedKey, setCopiedKey] = useState(null);
  const copyTimerRef = useRef(null);

  const copyCell = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  return (
    <Layout title="Email setup">
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
          Configure email sending <strong>once for your account</strong>. Every workspace you create will use this
          verified domain — you do not need to set it up again per workspace.
        </p>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
        ) : (
          <>
            {error && (
              <div className="camp-card" style={{ marginBottom: 16, borderLeft: '4px solid #ef4444' }}>
                <p style={{ margin: 0, color: '#ef4444', fontSize: 14 }}>{error}</p>
              </div>
            )}
            {msg && (
              <div className="camp-card" style={{ marginBottom: 16, borderLeft: '4px solid #22c55e' }}>
                <p style={{ margin: 0, color: '#22c55e', fontSize: 14 }}>{msg}</p>
              </div>
            )}

            <div className="camp-card" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h3 className="camp-card__title" style={{ margin: 0 }}>Verification status</h3>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: `${badge.color}22`,
                    color: badge.color,
                  }}
                >
                  {status?.verified ? 'Verified — all workspaces can send' : badge.text}
                </span>
              </div>
              {status?.domain && (
                <p style={{ marginTop: 12, fontSize: 14, color: 'var(--text-muted)' }}>
                  Sending domain: <strong style={{ color: 'var(--text-primary)' }}>{status.domain}</strong>
                </p>
              )}
              <DnsChecksSummary checks={status?.dns_checks} />
              <p style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                Check verification status queries Amazon SES, live DNS, and MXToolbox SuperTool validation.
              </p>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                style={{ marginTop: 16 }}
                onClick={() => loadStatus(true)}
                disabled={refreshing}
              >
                {refreshing ? 'Checking…' : 'Check verification status'}
              </button>
            </div>

            <div className="camp-card" style={{ marginBottom: 20 }} data-tour="email-setup-form">
              <h3 className="camp-card__title">1. Add your domain</h3>
              {demoMode ? (
                <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>
                  Domain verification is pre-configured in the demo environment.
                </p>
              ) : (
              <form onSubmit={startVerification}>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Domain to send from</label>
                  <input
                    type="text"
                    className="luxury-modal-input"
                    placeholder="yourbrand.com or mail.yourbrand.com"
                    value={domainInput}
                    onChange={e => setDomainInput(e.target.value)}
                    required
                  />
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                    Use the same domain as your From address (e.g. news@yourbrand.com → yourbrand.com).
                  </p>
                </div>
                <button type="submit" className="btn btn--primary" disabled={submitting || !domainInput.trim()}>
                  {submitting ? 'Starting…' : status?.domain ? 'Update domain & refresh DNS records' : 'Generate DNS records'}
                </button>
              </form>
              )}
            </div>

            {status?.dns_records?.length > 0 && (
              <div className="camp-card" style={{ marginBottom: 20 }}>
                <h3 className="camp-card__title">2. DNS records</h3>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                  Add each row at your DNS host. Propagation can take up to 48 hours; then use Check verification above.
                  Click a <strong>Name / Host</strong> or <strong>Value</strong> cell to copy it. Status reflects live DNS lookups.
                </p>
                <div className="table-wrap">
                  <table className="camp-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Name / Host</th>
                        <th>Value</th>
                        <th>Status</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.dns_records.map((row, i) => {
                        const checkStyle = CHECK_STATUS_STYLES[row.check_status] || CHECK_STATUS_STYLES.unknown;
                        return (
                        <tr key={i} className="camp-row">
                          <td className="camp-cell"><code>{row.type}</code></td>
                          <td
                            className="camp-cell dns-copy-cell"
                            style={{ wordBreak: 'break-all', maxWidth: 200 }}
                            onClick={() => copyCell(row.name, `${i}-name`)}
                            title="Click to copy"
                            role="button"
                            tabIndex={0}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyCell(row.name, `${i}-name`); } }}
                          >
                            {row.name}
                            {copiedKey === `${i}-name` && <span className="dns-copied-balloon">Copied</span>}
                          </td>
                          <td
                            className="camp-cell dns-copy-cell"
                            style={{ wordBreak: 'break-all', maxWidth: 280 }}
                            onClick={() => copyCell(row.value, `${i}-value`)}
                            title="Click to copy"
                            role="button"
                            tabIndex={0}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyCell(row.value, `${i}-value`); } }}
                          >
                            {row.value}
                            {copiedKey === `${i}-value` && <span className="dns-copied-balloon">Copied</span>}
                          </td>
                          <td className="camp-cell">
                            <DnsCheckBadge
                              label={checkStyle.label}
                              color={checkStyle.color}
                              title={rowStatusTooltip(row)}
                            />
                          </td>
                          <td className="camp-cell camp-cell--muted" style={{ fontSize: 12 }}>{row.purpose}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <DeliverabilityScoreWidget data={deliverability} />

            <MxToolboxValidation mxtoolbox={status?.mxtoolbox} />

            {status?.verified && (
              <div className="camp-card" style={{ marginBottom: 20 }}>
                <h3 className="camp-card__title">3. Default sender (optional)</h3>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                  Pre-fill new campaigns in any workspace. From email must be on @{status.domain}.
                </p>
                <form onSubmit={demoMode ? (e) => e.preventDefault() : saveDefaultSender}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div className="luxury-modal-field">
                      <label className="luxury-modal-label">From name</label>
                      <input
                        className="luxury-modal-input"
                        value={senderName}
                        onChange={e => setSenderName(e.target.value)}
                        placeholder="Your Brand"
                        readOnly={demoMode}
                      />
                    </div>
                    <div className="luxury-modal-field">
                      <label className="luxury-modal-label">From email</label>
                      <input
                        type="email"
                        className="luxury-modal-input"
                        value={senderEmail}
                        onChange={e => setSenderEmail(e.target.value)}
                        placeholder={`news@${status.domain}`}
                        readOnly={demoMode}
                      />
                    </div>
                  </div>
                  {!demoMode && (
                  <button type="submit" className="btn btn--primary" style={{ marginTop: 12 }} disabled={savingSender}>
                    {savingSender ? 'Saving…' : 'Save default sender'}
                  </button>
                  )}
                </form>
              </div>
            )}

            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {demoMode && demoWorkspace ? (
                <Link to={`/workspaces/${demoWorkspace.id}/campaigns?demo=1`} style={{ color: '#2563eb' }}>
                  ← Back to campaigns
                </Link>
              ) : (
                <Link to="/workspaces" style={{ color: '#2563eb' }}>
                  ← Back to workspaces
                </Link>
              )}
            </p>
          </>
        )}
      </div>
    </Layout>
  );
}
