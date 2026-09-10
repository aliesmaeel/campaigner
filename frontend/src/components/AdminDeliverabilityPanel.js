import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import DeliverabilityTrendChart from './DeliverabilityTrendChart';

const RANGES = [
  { id: '1h', label: '1 hour' },
  { id: '3h', label: '3 hours' },
  { id: '12h', label: '12 hours' },
  { id: '1d', label: '1 day' },
  { id: '3d', label: '3 days' },
  { id: '1w', label: '1 week' },
  { id: '1month', label: '1 month' },
  { id: 'custom', label: 'Custom' },
];

const REFRESH_OPTIONS = [
  { id: 'off', label: 'Off', ms: 0 },
  { id: '10s', label: '10 sec', ms: 10000 },
  { id: '1m', label: '1 min', ms: 60000 },
  { id: '2m', label: '2 min', ms: 120000 },
  { id: '5m', label: '5 min', ms: 300000 },
  { id: '15m', label: '15 min', ms: 900000 },
];

const RATE_METRICS = new Set(['bounce_rate', 'complaint_rate']);

const UNKNOWN_BOUNCE_FILTER = '__unknown__';

const BOUNCE_SUBTYPE_LABELS = {
  MailboxFull: 'Mailbox full',
  General: 'General',
  NoEmail: 'Address does not exist',
  Suppressed: 'SES suppression list',
  Undetermined: 'Undetermined',
};

function bounceTypeLabel(type) {
  if (!type) return 'Unknown';
  return type;
}

function bounceSubtypeLabel(subType) {
  if (!subType) return 'Unknown';
  return BOUNCE_SUBTYPE_LABELS[subType] || subType;
}

function buildFilterParams({ range, userFilter, workspaceFilter, campaignFilter, customStart, customEnd }) {
  const params = { range };
  if (campaignFilter) {
    params.tenant = `campaign:${campaignFilter}`;
  } else if (workspaceFilter) {
    params.tenant = `workspace:${workspaceFilter}`;
  } else if (userFilter) {
    params.tenant = `user:${userFilter}`;
  }
  if (range === 'custom') {
    if (!customStart) return null;
    params.start = new Date(customStart).toISOString();
    if (customEnd) params.end = new Date(customEnd).toISOString();
  }
  return params;
}

function buildBounceBreakdownParams(baseParams, {
  bounceTypeFilter,
  bounceSubtypeFilter,
  suppressedFilter,
}) {
  const params = { ...baseParams };
  if (bounceTypeFilter) params.bounce_type = bounceTypeFilter;
  if (bounceSubtypeFilter) params.bounce_sub_type = bounceSubtypeFilter;
  if (suppressedFilter && suppressedFilter !== 'all') params.suppressed = suppressedFilter;
  return params;
}

function bounceFilterKey(value) {
  return value ?? UNKNOWN_BOUNCE_FILTER;
}

function recentCountLabel(breakdown, hasFilters) {
  if (!breakdown) return '';
  if (!hasFilters) return 'Latest 25 bounces';
  const shown = breakdown.recent?.length ?? 0;
  const total = breakdown.recent_total ?? shown;
  if (shown >= total) return `Showing ${total}`;
  return `Showing ${shown} of ${total}`;
}

function BounceBreakdownSection({
  breakdown,
  auth,
  onSuppressed,
  bounceTypeFilter,
  onBounceTypeFilterChange,
  bounceSubtypeFilter,
  onBounceSubtypeFilterChange,
  suppressedFilter,
  onSuppressedFilterChange,
}) {
  const [suppressing, setSuppressing] = useState({});
  const [suppressError, setSuppressError] = useState('');
  const [localSuppressed, setLocalSuppressed] = useState({});

  const recentRows = breakdown?.recent || [];
  const hasFilters = !!(bounceTypeFilter || bounceSubtypeFilter || (suppressedFilter && suppressedFilter !== 'all'));

  const typeOptions = useMemo(() => {
    const counts = new Map();
    (breakdown?.by_subtype || []).forEach((row) => {
      const key = bounceFilterKey(row.bounce_type);
      counts.set(key, (counts.get(key) || 0) + row.count);
    });
    return [...counts.entries()]
      .sort((a, b) => bounceTypeLabel(a[0] === UNKNOWN_BOUNCE_FILTER ? null : a[0])
        .localeCompare(bounceTypeLabel(b[0] === UNKNOWN_BOUNCE_FILTER ? null : b[0])));
  }, [breakdown]);

  const subtypeOptions = useMemo(() => {
    const counts = new Map();
    (breakdown?.by_subtype || []).forEach((row) => {
      const typeKey = bounceFilterKey(row.bounce_type);
      if (bounceTypeFilter && typeKey !== bounceTypeFilter) return;
      const subKey = bounceFilterKey(row.bounce_sub_type);
      counts.set(subKey, (counts.get(subKey) || 0) + row.count);
    });
    return [...counts.entries()]
      .sort((a, b) => bounceSubtypeLabel(a[0] === UNKNOWN_BOUNCE_FILTER ? null : a[0])
        .localeCompare(bounceSubtypeLabel(b[0] === UNKNOWN_BOUNCE_FILTER ? null : b[0])));
  }, [breakdown, bounceTypeFilter]);

  if (!breakdown) return null;

  const handleTypeFilterChange = (value) => {
    onBounceTypeFilterChange(value);
    if (value && bounceSubtypeFilter) {
      const stillValid = (breakdown.by_subtype || []).some(
        (row) => bounceFilterKey(row.bounce_type) === value
          && bounceFilterKey(row.bounce_sub_type) === bounceSubtypeFilter,
      );
      if (!stillValid) onBounceSubtypeFilterChange('');
    }
  };

  const handleSuppress = async (row) => {
    const email = row.email;
    setSuppressError('');
    setSuppressing((prev) => ({ ...prev, [email]: true }));
    try {
      await axios.post(`${API}/admin/deliverability/suppress-email`, {
        email,
        bounce_type: row.bounce_type,
        bounce_sub_type: row.bounce_sub_type,
        diagnostic: row.error,
      }, auth());
      setLocalSuppressed((prev) => ({ ...prev, [email]: true }));
      onSuppressed?.(email);
    } catch (err) {
      setSuppressError(err.response?.data?.message || `Failed to suppress ${email}`);
    } finally {
      setSuppressing((prev) => ({ ...prev, [email]: false }));
    }
  };

  const isRowSuppressed = (row) => row.is_suppressed || localSuppressed[row.email];

  const total = breakdown.total_bounces || 0;
  const typeCount = (type) => {
    const row = (breakdown.by_type || []).find(r => (r.bounce_type || null) === type);
    return row?.count || 0;
  };
  const permanent = typeCount('Permanent');
  const transient = typeCount('Transient');
  const unknownCount = typeCount(null);

  const summaryCards = [
    { label: 'Permanent', value: permanent, color: '#dc2626' },
    { label: 'Transient', value: transient, color: '#d97706' },
    { label: 'Unknown', value: unknownCount, color: '#6b7280' },
  ];

  return (
    <div className="camp-card-full" style={{ marginBottom: 20 }}>
      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>Bounce breakdown</h3>
      {total === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>No bounces in this range.</p>
      ) : (
        <>
          <div className="campaign-stats-row" style={{ marginBottom: 16 }}>
            {summaryCards.map(card => (
              <div key={card.label} className="campaign-stat-card">
                <div className="campaign-stat-card__value" style={{ color: card.color }}>{card.value}</div>
                <div className="campaign-stat-card__label">{card.label}</div>
              </div>
            ))}
          </div>

          <div style={{ overflowX: 'auto', marginBottom: 20 }}>
            <table className="admin-table admin-table--stack" style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Subtype</th>
                  <th style={{ textAlign: 'left' }}>Type</th>
                  <th style={{ textAlign: 'right' }}>Count</th>
                  <th style={{ textAlign: 'right' }}>% of bounces</th>
                </tr>
              </thead>
              <tbody>
                {(breakdown.by_subtype || []).map((row) => {
                  const pct = total > 0 ? ((row.count / total) * 100).toFixed(1) : '0.0';
                  const key = `${row.bounce_type || 'null'}-${row.bounce_sub_type || 'null'}`;
                  return (
                    <tr key={key}>
                      <td data-label="Subtype">{bounceSubtypeLabel(row.bounce_sub_type)}</td>
                      <td data-label="Type">{bounceTypeLabel(row.bounce_type)}</td>
                      <td data-label="Count">{row.count}</td>
                      <td data-label="% of bounces">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Recent bounces</h4>
              <select
                className="camp-input"
                style={{ width: 'auto', fontSize: 12 }}
                value={bounceTypeFilter}
                onChange={(e) => handleTypeFilterChange(e.target.value)}
                aria-label="Filter by bounce type"
              >
                <option value="">Type: All</option>
                {typeOptions.map(([type, count]) => (
                  <option key={type} value={type}>
                    {bounceTypeLabel(type === UNKNOWN_BOUNCE_FILTER ? null : type)} ({count})
                  </option>
                ))}
              </select>
              <select
                className="camp-input"
                style={{ width: 'auto', fontSize: 12 }}
                value={bounceSubtypeFilter}
                onChange={(e) => onBounceSubtypeFilterChange(e.target.value)}
                aria-label="Filter by bounce subtype"
              >
                <option value="">Subtype: All</option>
                {subtypeOptions.map(([subType, count]) => (
                  <option key={subType} value={subType}>
                    {bounceSubtypeLabel(subType === UNKNOWN_BOUNCE_FILTER ? null : subType)} ({count})
                  </option>
                ))}
              </select>
              <select
                className="camp-input"
                style={{ width: 'auto', fontSize: 12 }}
                value={suppressedFilter}
                onChange={(e) => onSuppressedFilterChange(e.target.value)}
                aria-label="Filter by suppression status"
              >
                <option value="all">Suppression: All</option>
                <option value="yes">Suppressed</option>
                <option value="no">Not suppressed</option>
              </select>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {recentCountLabel(breakdown, hasFilters)}
              </span>
            </div>
            {hasFilters && (
              <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--text-muted)' }}>
                Filtered from all bounces in this time range
              </p>
            )}
            {suppressError && (
              <div className="camp-alert camp-alert--error" style={{ marginBottom: 8, fontSize: 12 }}>
                {suppressError}
              </div>
            )}
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table admin-table--stack" style={{ fontSize: 12 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Email</th>
                    <th style={{ textAlign: 'left' }}>Type</th>
                    <th style={{ textAlign: 'left' }}>Subtype</th>
                    <th style={{ textAlign: 'left' }}>When</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--text-muted)', padding: '12px 8px' }}>
                        No bounces match the selected filters.
                      </td>
                    </tr>
                  ) : recentRows.map((row) => (
                    <tr key={`${row.email}-${row.created_at}`}>
                      <td data-label="Email" style={{ fontFamily: 'monospace' }}>{row.email}</td>
                      <td data-label="Type">{bounceTypeLabel(row.bounce_type)}</td>
                      <td data-label="Subtype">{bounceSubtypeLabel(row.bounce_sub_type)}</td>
                      <td data-label="When">{row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</td>
                      <td data-label="Actions">
                        {isRowSuppressed(row) ? (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Suppressed</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={!!suppressing[row.email]}
                            onClick={() => handleSuppress(row)}
                          >
                            {suppressing[row.email] ? 'Adding…' : 'Add to suppressions'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function healthColor(metric) {
  if (!metric.threshold || !RATE_METRICS.has(metric.id)) return undefined;
  const v = metric.summary.value;
  if (v >= metric.threshold.critical) return '#dc2626';
  if (v >= metric.threshold.warning) return '#d97706';
  return '#16a34a';
}


function SoftBounceSettingsCard({ auth }) {
  const [form, setForm] = useState({ threshold: 2, window_days: 14, cooldown_days: 7 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    axios.get(`${API}/admin/deliverability/soft-bounce-settings`, auth())
      .then((r) => {
        if (!cancelled) {
          setForm({
            threshold: r.data.threshold,
            window_days: r.data.window_days,
            cooldown_days: r.data.cooldown_days,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load soft-bounce settings');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [auth]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const r = await axios.put(`${API}/admin/deliverability/soft-bounce-settings`, {
        threshold: Number(form.threshold),
        window_days: Number(form.window_days),
        cooldown_days: Number(form.cooldown_days),
      }, auth());
      setForm(r.data.settings);
      setSuccess(r.data.message || 'Saved');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="camp-card camp-card--full mb-4">
      <h3 className="camp-card__title" style={{ marginTop: 0 }}>Soft-bounce cool-down</h3>
      <p className="text-body-secondary mb-3" style={{ fontSize: 13, lineHeight: 1.5, maxWidth: '42rem' }}>
        After a contact hits the transient-bounce count inside the lookback window, pause sending for the cool-down period.
        Example: threshold 1, window 30 days, cool-down 30 days = one soft bounce in a month pauses them for 30 days.
      </p>
      {loading ? (
        <p className="text-body-secondary mb-0" style={{ fontSize: 13 }}>Loading…</p>
      ) : (
        <form onSubmit={save}>
          <div className="row g-3 align-items-end">
            <div className="col-sm-6 col-xl-3">
              <label className="luxury-modal-label mb-1" htmlFor="soft-bounce-threshold">
                Transient bounces required
              </label>
              <input
                id="soft-bounce-threshold"
                type="number"
                min={1}
                max={100}
                className="luxury-modal-input"
                value={form.threshold}
                onChange={(e) => setForm((f) => ({ ...f, threshold: e.target.value }))}
                required
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <label className="luxury-modal-label mb-1" htmlFor="soft-bounce-window">
                Within (days)
              </label>
              <input
                id="soft-bounce-window"
                type="number"
                min={1}
                max={365}
                className="luxury-modal-input"
                value={form.window_days}
                onChange={(e) => setForm((f) => ({ ...f, window_days: e.target.value }))}
                required
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <label className="luxury-modal-label mb-1" htmlFor="soft-bounce-cooldown">
                Cool-down (days)
              </label>
              <input
                id="soft-bounce-cooldown"
                type="number"
                min={1}
                max={365}
                className="luxury-modal-input"
                value={form.cooldown_days}
                onChange={(e) => setForm((f) => ({ ...f, cooldown_days: e.target.value }))}
                required
              />
            </div>
            <div className="col-sm-6 col-xl-3">
              <button type="submit" className="btn btn--primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      )}
      {error && <div className="camp-alert camp-alert--error mt-3 mb-0">{error}</div>}
      {success && <div className="camp-alert camp-alert--success mt-3 mb-0">{success}</div>}
      {!loading && (
        <p className="text-body-secondary mb-0 mt-3" style={{ fontSize: 13 }}>
          Current rule: <strong className="text-body">{form.threshold}</strong> transient bounce(s)
          in <strong className="text-body">{form.window_days}</strong> day(s)
          → cool-down <strong className="text-body">{form.cooldown_days}</strong> day(s).
        </p>
      )}
    </div>
  );
}

function SesSuppressionSyncCard({ auth }) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const sync = async () => {
    setSyncing(true);
    setError('');
    setSuccess('');
    try {
      const r = await axios.post(`${API}/admin/deliverability/sync-ses-suppressions`, {}, auth());
      setSuccess(r.data.message || 'Synced');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to sync the SES suppression list');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="camp-card camp-card--full mb-4">
      <h3 className="camp-card__title" style={{ marginTop: 0 }}>SES account suppression list</h3>
      <p className="text-body-secondary mb-3" style={{ fontSize: 13, lineHeight: 1.5, maxWidth: '42rem' }}>
        SES silently drops sends to addresses on your AWS account&apos;s suppression list. Syncing imports them into
        the app&apos;s suppressions and deactivates matching contacts, so campaigns skip them before sending.
        Runs daily at 23:00 UTC; use Sync now after changing the list in AWS.
      </p>
      <button type="button" className="btn btn--primary" disabled={syncing} onClick={sync}>
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
      {error && <div className="camp-alert camp-alert--error mt-3 mb-0">{error}</div>}
      {success && <div className="camp-alert camp-alert--success mt-3 mb-0">{success}</div>}
    </div>
  );
}

export default function AdminDeliverabilityPanel({ users, workspaces, auth }) {
  const [statistic, setStatistic] = useState('sum');
  const [range, setRange] = useState('1d');
  const [refresh, setRefresh] = useState('off');
  const [userFilter, setUserFilter] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('');
  const [campaignFilter, setCampaignFilter] = useState('');
  const [campaigns, setCampaigns] = useState([]);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState(null);
  const [bounceBreakdown, setBounceBreakdown] = useState(null);
  const [bounceTypeFilter, setBounceTypeFilter] = useState('');
  const [bounceSubtypeFilter, setBounceSubtypeFilter] = useState('');
  const [suppressedFilter, setSuppressedFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const intervalRef = useRef(null);

  useEffect(() => {
    axios.get(`${API}/admin/deliverability/campaigns`, auth())
      .then(r => setCampaigns(r.data))
      .catch(() => setCampaigns([]));
  }, [auth]);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = buildFilterParams({
        range,
        userFilter,
        workspaceFilter,
        campaignFilter,
        customStart,
        customEnd,
      });
      if (!params) {
        setError('Select a custom start time.');
        setLoading(false);
        return;
      }
      const metricParams = { ...params, statistic };
      const breakdownParams = buildBounceBreakdownParams(params, {
        bounceTypeFilter,
        bounceSubtypeFilter,
        suppressedFilter,
      });
      const [metricsRes, breakdownRes] = await Promise.all([
        axios.get(`${API}/admin/deliverability/metrics`, { ...auth(), params: metricParams }),
        axios.get(`${API}/admin/deliverability/bounce-breakdown`, { ...auth(), params: breakdownParams }),
      ]);
      setData(metricsRes.data);
      setBounceBreakdown(breakdownRes.data);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load deliverability metrics');
    } finally {
      setLoading(false);
    }
  }, [statistic, range, userFilter, workspaceFilter, campaignFilter, customStart, customEnd, bounceTypeFilter, bounceSubtypeFilter, suppressedFilter, auth]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    const opt = REFRESH_OPTIONS.find(o => o.id === refresh);
    if (!opt?.ms) return undefined;

    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      fetchMetrics();
    };
    intervalRef.current = setInterval(tick, opt.ms);
    return () => clearInterval(intervalRef.current);
  }, [refresh, fetchMetrics]);

  const visibleWorkspaces = useMemo(() => {
    if (!userFilter) return workspaces;
    const ownerId = Number(userFilter);
    return workspaces.filter(w => (w.owner_id ?? w.owner?.id) === ownerId);
  }, [workspaces, userFilter]);

  const onUserChange = (value) => {
    setUserFilter(value);
    setWorkspaceFilter('');
    setCampaignFilter('');
  };

  const onWorkspaceChange = (value) => {
    setWorkspaceFilter(value);
    setCampaignFilter('');
  };

  const visibleCampaigns = useMemo(() => {
    if (workspaceFilter) {
      return campaigns.filter(c => String(c.workspace_id) === workspaceFilter);
    }
    if (userFilter) {
      const ownerId = Number(userFilter);
      return campaigns.filter(c => c.owner_id === ownerId);
    }
    return campaigns;
  }, [campaigns, workspaceFilter, userFilter]);

  const filterHint = (() => {
    if (campaignFilter && (workspaceFilter || userFilter)) {
      return 'Filtering by campaign (overrides workspace and user)';
    }
    if (workspaceFilter && userFilter) {
      return 'Filtering by workspace (overrides user)';
    }
    return null;
  })();

  const headlineMetrics = (data?.metrics || []).filter(m =>
    ['bounce_rate', 'complaint_rate', 'send', 'delivery', 'bounce', 'complaint'].includes(m.id)
  );

  const chartMetrics = (data?.metrics || []).filter(m =>
    ['send', 'bounce_rate', 'complaint_rate', 'bounce', 'complaint'].includes(m.id)
  );

  return (
    <div>
      <SesSuppressionSyncCard auth={auth} />
      <SoftBounceSettingsCard auth={auth} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {['average', 'sum'].map(s => (
            <button
              key={s}
              type="button"
              className={`btn btn--sm ${statistic === s ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setStatistic(s)}
            >
              {s === 'average' ? 'Average' : 'Sum'}
            </button>
          ))}
        </div>

        <select
          className="camp-input"
          style={{ width: 'auto', maxWidth: 220 }}
          value={userFilter}
          onChange={e => onUserChange(e.target.value)}
          aria-label="Filter by user"
        >
          <option value="">User: All</option>
          {users.map(u => (
            <option key={u.id} value={String(u.id)}>{u.email}</option>
          ))}
        </select>

        <select
          className="camp-input"
          style={{ width: 'auto', maxWidth: 220 }}
          value={workspaceFilter}
          onChange={e => onWorkspaceChange(e.target.value)}
          aria-label="Filter by workspace"
        >
          <option value="">Workspace: All</option>
          {visibleWorkspaces.map(w => (
            <option key={w.id} value={String(w.id)}>{w.name}</option>
          ))}
        </select>

        <select
          className="camp-input"
          style={{ width: 'auto', maxWidth: 240 }}
          value={campaignFilter}
          onChange={e => setCampaignFilter(e.target.value)}
          aria-label="Filter by campaign"
        >
          <option value="">Campaign: All</option>
          {visibleCampaigns.map(c => (
            <option key={c.id} value={String(c.id)}>
              {workspaceFilter ? c.name : `${c.name} (${c.workspace_name || 'workspace'})`}
            </option>
          ))}
        </select>

        <select className="camp-input" style={{ width: 'auto' }} value={range} onChange={e => setRange(e.target.value)}>
          {RANGES.map(r => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>

        <select className="camp-input" style={{ width: 'auto' }} value={refresh} onChange={e => setRefresh(e.target.value)}>
          {REFRESH_OPTIONS.map(r => (
            <option key={r.id} value={r.id}>Refresh: {r.label}</option>
          ))}
        </select>

        <button type="button" className="btn btn--secondary btn--sm" onClick={fetchMetrics} disabled={loading}>
          {loading ? '…' : '↻'}
        </button>

        {lastUpdated && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Updated {lastUpdated.toLocaleTimeString()}
            {data?.source === 'database' ? ' · app data' : ' · CloudWatch'}
            {data?.reputation_source === 'cloudwatch' ? ' · reputation from CloudWatch' : ''}
          </span>
        )}

        {filterHint && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)', width: '100%' }}>{filterHint}</span>
        )}
      </div>

      {range === 'custom' && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <input type="datetime-local" className="camp-input" value={customStart} onChange={e => setCustomStart(e.target.value)} />
          <input type="datetime-local" className="camp-input" value={customEnd} onChange={e => setCustomEnd(e.target.value)} />
        </div>
      )}

      {error && <div className="camp-alert camp-alert--error" style={{ marginBottom: 12 }}>{error}</div>}

      {loading && !data ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading metrics…</p>
      ) : data ? (
        <>
          <div className="campaign-stats-row" style={{ marginBottom: 20 }}>
            {headlineMetrics.map(m => (
              <div key={m.id} className="campaign-stat-card">
                <div className="campaign-stat-card__value" style={{ color: healthColor(m) }}>{m.summary.formatted}</div>
                <div className="campaign-stat-card__label">{m.name}</div>
              
              </div>
            ))}
          </div>

          <BounceBreakdownSection
            breakdown={bounceBreakdown}
            auth={auth}
            onSuppressed={fetchMetrics}
            bounceTypeFilter={bounceTypeFilter}
            onBounceTypeFilterChange={setBounceTypeFilter}
            bounceSubtypeFilter={bounceSubtypeFilter}
            onBounceSubtypeFilterChange={setBounceSubtypeFilter}
            suppressedFilter={suppressedFilter}
            onSuppressedFilterChange={setSuppressedFilter}
          />

          <div className="dlv-charts" style={{ opacity: loading ? 0.6 : 1 }}>
            {chartMetrics.map(m => (
              <DeliverabilityTrendChart
                key={m.id}
                metric={m}
                period={data.period}
                isRate={RATE_METRICS.has(m.id)}
                statistic={data.statistic}
                start={data.start}
                end={data.end}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
