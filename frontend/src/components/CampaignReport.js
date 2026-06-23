import React, { useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const pct = (n) => (n == null || Number.isNaN(n) ? '—' : `${Number(n).toFixed(2)}%`);

const shortLink = (url, max = 48) => {
  if (!url) return '';
  const s = url.replace(/^https?:\/\//i, '');
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

function DonutChart({ segments, size = 168 }) {
  const filtered = segments.filter((s) => s.value > 0);
  const total = filtered.reduce((sum, s) => sum + s.value, 0) || 1;
  const r = 38;
  const stroke = 14;
  const cx = 50;
  const cy = 50;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="campaign-report-donut">
      <svg
        className="campaign-report-donut__svg"
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label="Delivery breakdown chart"
      >
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(107,114,128,0.2)" strokeWidth={stroke} />
        {filtered.map((seg) => {
          const dash = (seg.value / total) * circumference;
          const el = (
            <circle
              key={seg.label}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          );
          offset += dash;
          return el;
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fill="var(--text-muted)">Total</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text-primary)">
          {total.toLocaleString()}
        </text>
      </svg>
      <div className="campaign-report-donut__legend">
        {segments.map((seg) => (
          <div key={seg.label} className="campaign-report-donut__legend-item">
            <span className="campaign-report-donut__swatch" style={{ background: seg.color }} />
            <span className="campaign-report-donut__legend-label">{seg.label}</span>
            <span className="campaign-report-donut__legend-value">
              {seg.value.toLocaleString()}
              {seg.rate != null ? ` (${pct(seg.rate)})` : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FunnelBarChart({ items }) {
  const maxRate = Math.max(...items.map((i) => i.rate || 0), 1);
  return (
    <div className="campaign-report-funnel-chart">
      {items.map((item) => {
        const barPct = Math.max(6, ((item.rate || 0) / maxRate) * 100);
        return (
          <div key={item.label} className="campaign-report-funnel-chart__col">
            <div className="campaign-report-funnel-chart__rate" style={{ color: item.color }}>
              {pct(item.rate)}
            </div>
            <div className="campaign-report-funnel-chart__bar-wrap">
              <div
                className="campaign-report-funnel-chart__bar"
                style={{ height: `${barPct}%`, background: item.color }}
              />
            </div>
            <div className="campaign-report-funnel-chart__name">{item.label}</div>
            <div className="campaign-report-funnel-chart__detail">{item.detail}</div>
          </div>
        );
      })}
    </div>
  );
}

function HorizontalBarChart({ items, valueKey = 'value', labelKey = 'label', color = '#8b5cf6', formatValue }) {
  const max = Math.max(...items.map((i) => i[valueKey] || 0), 0.0001);
  const fmt = formatValue || ((v) => String(v));

  return (
    <div className="campaign-report-bars">
      {items.map((item, i) => (
        <div key={i} className="campaign-report-bars__row">
          <span className="campaign-report-bars__label" title={item[labelKey]}>{item[labelKey]}</span>
          <span className="campaign-report-bars__value">{fmt(item[valueKey])}</span>
          <div className="campaign-report-bars__track">
            <div
              className="campaign-report-bars__fill"
              style={{
                width: `${Math.min(100, ((item[valueKey] || 0) / max) * 100)}%`,
                background: item.color || color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatSection({ title, stats }) {
  return (
    <div className="camp-card camp-card--full">
      <h4 className="campaign-report__section-title">{title}</h4>
      <div className="campaign-stats-row" style={{ marginBottom: 0 }}>
        {stats.map((s) => (
          <div key={s.label} className="campaign-stat-card">
            <div className="campaign-stat-card__value" style={s.color ? { color: s.color } : undefined}>
              {s.value ?? 0}
            </div>
            <div className="campaign-stat-card__label">{s.label}</div>
            {s.sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{s.sub}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CampaignReport({
  workspaceId,
  campaignId,
  campaignName,
  sendingStatus,
  onError,
}) {
  const navigate = useNavigate();
  const [engagement, setEngagement] = useState(null);
  const [engagementLoading, setEngagementLoading] = useState(false);
  const [exportingType, setExportingType] = useState(null);
  const [linkFilter, setLinkFilter] = useState('all');
  const [relaunching, setRelaunching] = useState(false);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const loadEngagement = useCallback(async () => {
    if (!campaignId) return;
    setEngagementLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/engagement`,
        { headers: headers() }
      );
      setEngagement(res.data);
      setLinkFilter('all');
    } catch {
      setEngagement(null);
      onError?.('Could not load engagement data.');
    } finally {
      setEngagementLoading(false);
    }
  }, [workspaceId, campaignId, onError]);

  useEffect(() => {
    loadEngagement();
  }, [loadEngagement]);

  const downloadEngagementCsv = async (type, linkUrl = null) => {
    setExportingType(linkUrl ? `clicks:${linkUrl}` : type);
    try {
      const params = { type };
      if (linkUrl) params.link_url = linkUrl;
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/engagement/export`,
        { headers: headers(), params, responseType: 'blob' }
      );
      const disposition = res.headers['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `campaign-${campaignId}-${type}.csv`;
      downloadBlob(res.data, filename);
    } catch {
      onError?.('Failed to download CSV');
    } finally {
      setExportingType(null);
    }
  };

  const handleRelaunch = async () => {
    if (!window.confirm('Resend this campaign to the same audience with the same email design? A new campaign will be created and queued for sending.')) {
      return;
    }
    setRelaunching(true);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/relaunch`,
        {},
        { headers: headers() }
      );
      const newId = res.data.campaign?.id;
      const n = res.data?.recipients;
      if (typeof n === 'number' && n === 0) {
        onError?.('No contacts in the audience can receive this email.');
        return;
      }
      navigate(newId
        ? `/workspaces/${workspaceId}/campaigns/${newId}/edit`
        : `/workspaces/${workspaceId}/campaigns`);
    } catch (e) {
      onError?.(e.response?.data?.message || 'Failed to relaunch campaign');
    } finally {
      setRelaunching(false);
    }
  };

  if (!campaignId) {
    return (
      <p style={{ color: 'var(--text-muted)' }}>Select a sent campaign to view its report.</p>
    );
  }

  const summary = engagement?.summary;
  const delivered = summary?.delivered ?? 0;
  const uniqueOpens = summary?.unique_opens ?? 0;
  const uniqueClicks = summary?.unique_clicks ?? 0;
  const openedNotClicked = Math.max(0, uniqueOpens - uniqueClicks);
  const deliveredNotOpened = Math.max(0, delivered - uniqueOpens);

  const funnelItems = summary ? [
    {
      label: 'Delivered',
      rate: summary.delivery_rate,
      detail: `${summary.delivered?.toLocaleString() ?? 0} of ${summary.recipients?.toLocaleString() ?? 0}`,
      color: '#22c55e',
    },
    {
      label: 'Opened',
      rate: summary.open_rate,
      detail: `${summary.unique_opens?.toLocaleString() ?? 0} unique`,
      color: '#3b82f6',
    },
    {
      label: 'Clicked',
      rate: summary.click_rate,
      detail: `${summary.unique_clicks?.toLocaleString() ?? 0} unique`,
      color: '#8b5cf6',
    },
  ] : [];

  const deliverySegments = summary ? [
    { label: 'Delivered', value: summary.delivered ?? 0, color: '#22c55e', rate: summary.delivery_rate },
    { label: 'Bounced', value: summary.bounced ?? 0, color: '#ef4444', rate: summary.bounce_rate },
    { label: 'Failed', value: summary.failed ?? 0, color: '#a855f7' },
    { label: 'Complaints', value: summary.complained ?? 0, color: '#dc2626', rate: summary.complaint_rate },
  ] : [];

  const audienceBreakdown = summary ? [
    { label: 'Delivered, no open', value: deliveredNotOpened, color: '#6b7280' },
    { label: 'Opened, no click', value: openedNotClicked, color: '#3b82f6' },
    { label: 'Clicked a link', value: uniqueClicks, color: '#8b5cf6' },
  ] : [];

  const linkChartItems = (engagement?.links || [])
    .slice()
    .sort((a, b) => (b.click_rate || 0) - (a.click_rate || 0))
    .slice(0, 8)
    .map((link) => ({
      label: shortLink(link.link_url, 40),
      value: link.click_rate || 0,
      color: '#8b5cf6',
    }));

  return (
    <div className="campaign-report">
      <div className="camp-card camp-card--full campaign-report__header">
        <div>
          <h3 className="camp-card__title">Engagement report</h3>
          {campaignName && (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{campaignName}</p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleRelaunch}
            disabled={relaunching || !sendingStatus?.verified}
            title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
          >
            {relaunching ? 'Relaunching…' : '↻ Relaunch'}
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={loadEngagement} disabled={engagementLoading}>
            {engagementLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {engagementLoading && !engagement ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Loading report…</p>
        </div>
      ) : engagement ? (
        <div className="campaign-report__grid">
          <div className="campaign-report__col campaign-report__col--stats">
            <StatSection
              title="Delivery"
              stats={[
                { label: 'Recipients', value: summary.recipients },
                { label: 'Delivered', value: summary.delivered, sub: pct(summary.delivery_rate) },
                { label: 'Failed', value: summary.failed, color: '#a855f7' },
                { label: 'Bounced', value: summary.bounced, sub: pct(summary.bounce_rate), color: '#ef4444' },
              ]}
            />

            <StatSection
              title="Engagement"
              stats={[
                { label: 'Total opens', value: summary.opens, sub: `${summary.unique_opens} unique people` },
                { label: 'Total clicks', value: summary.clicks, sub: `${summary.unique_clicks} unique people` },
                { label: 'Click-to-open', value: pct(summary.click_to_open_rate), sub: 'Of people who opened' },
              ]}
            />

            <StatSection
              title="List health"
              stats={[
                { label: 'Unsubscribes', value: summary.unsubscribes, sub: pct(summary.unsubscribe_rate), color: '#fb923c' },
                { label: 'Spam reports', value: summary.spam_reports, color: '#f87171' },
                { label: 'Complaints', value: summary.complained, sub: pct(summary.complaint_rate), color: '#dc2626' },
              ]}
            />

            {(engagement.links?.length > 0) && (
              <div className="camp-card camp-card--full">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                  <h4 className="campaign-report__section-title" style={{ margin: 0 }}>Link performance</h4>
                  <select
                    className="luxury-modal-input"
                    style={{ maxWidth: 320, padding: '8px 12px', fontSize: 13 }}
                    value={linkFilter}
                    onChange={e => setLinkFilter(e.target.value)}
                  >
                    <option value="all">All links ({engagement.links.length})</option>
                    {engagement.links.map((link, i) => (
                      <option key={i} value={link.link_url}>{shortLink(link.link_url, 56)}</option>
                    ))}
                  </select>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                  % of delivered recipients who clicked each link.
                </p>
                <div className="table-wrap">
                  <table className="camp-table">
                    <thead>
                      <tr>
                        <th>Link</th>
                        <th>Click rate</th>
                        <th>People</th>
                        <th>Clicks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(linkFilter === 'all' ? engagement.links : engagement.links.filter(l => l.link_url === linkFilter)).map((link, i) => (
                        <tr key={i} className="camp-row">
                          <td className="camp-cell camp-cell--muted" style={{ maxWidth: 360 }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={link.link_url}>
                              {link.link_url}
                            </div>
                            <div className="campaign-report-link-bar" style={{ marginTop: 8 }}>
                              <div className="campaign-report-link-bar__fill" style={{ width: `${Math.min(100, link.click_rate || 0)}%` }} />
                            </div>
                          </td>
                          <td className="camp-cell" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{pct(link.click_rate)}</td>
                          <td className="camp-cell">{link.unique_clicks.toLocaleString()}</td>
                          <td className="camp-cell camp-cell--muted">{link.clicks.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {linkFilter !== 'all' && (
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={exportingType?.startsWith('clicks:')}
                      onClick={() => downloadEngagementCsv('clicks', linkFilter)}
                    >
                      {exportingType?.startsWith('clicks:') ? 'Downloading…' : 'Download contacts who clicked this link'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="camp-card camp-card--full">
              <h4 className="campaign-report__section-title">Export contacts</h4>
              <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                Download who opened, clicked, unsubscribed, or reported spam — one row per contact.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {[
                  { type: 'opens', label: 'Opens CSV', count: summary.unique_opens },
                  { type: 'clicks', label: 'Clicks CSV', count: summary.unique_clicks },
                  { type: 'unsubscribes', label: 'Unsubscribes CSV', count: summary.unsubscribes },
                  { type: 'spam_reports', label: 'Spam reports CSV', count: summary.spam_reports },
                ].map(({ type, label, count }) => (
                  <button
                    key={type}
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={!count || exportingType === type}
                    onClick={() => downloadEngagementCsv(type)}
                  >
                    {exportingType === type ? 'Downloading…' : `${label} (${count})`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="campaign-report__col campaign-report__col--charts">
            <div className="camp-card camp-card--full campaign-report-chart">
              <h4 className="campaign-report-chart__title">Engagement funnel</h4>
              <FunnelBarChart items={funnelItems} />
            </div>

            <div className="camp-card camp-card--full campaign-report-chart">
              <h4 className="campaign-report-chart__title">Delivery breakdown</h4>
              <DonutChart segments={deliverySegments} />
            </div>

            <div className="camp-card camp-card--full campaign-report-chart">
              <h4 className="campaign-report-chart__title">Audience engagement</h4>
              <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
                Unique people among delivered recipients.
              </p>
              <HorizontalBarChart
                items={audienceBreakdown}
                formatValue={(v) => v.toLocaleString()}
              />
            </div>

            {linkChartItems.length > 0 && (
              <div className="camp-card camp-card--full campaign-report-chart">
                <h4 className="campaign-report-chart__title">Top links by click rate</h4>
                <HorizontalBarChart
                  items={linkChartItems}
                  formatValue={(v) => pct(v)}
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Could not load engagement data.</p>
        </div>
      )}
    </div>
  );
}
