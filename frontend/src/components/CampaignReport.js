import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import {
  pct,
  shortLink,
  DonutChart,
  FunnelBarChart,
  HorizontalBarChart,
  StatSection,
} from './engagement/EngagementCharts';
import { formatReportPeriodLabel, reportPeriodParams } from '../utils/reportPeriod';
import { formatDate } from '../utils/dates';

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const formatMoneyFromCents = (cents, currency) => {
  if (cents == null || !currency) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: String(currency).toUpperCase(),
    }).format(Number(cents) / 100);
  } catch {
    return `${(Number(cents) / 100).toFixed(2)} ${String(currency).toUpperCase()}`;
  }
};

const RECIPIENT_LISTS = {
  opens: { title: 'Opened', empty: 'No opens in this report.' },
  clicks: { title: 'Clicked', empty: 'No clicks in this report.' },
  unsubscribes: { title: 'Unsubscribed', empty: 'No unsubscribes in this report.' },
  spam_reports: { title: 'Spam reports', empty: 'No spam reports in this report.' },
  failed: { title: 'Failed recipients', empty: 'No rows.' },
  bounced: { title: 'Bounced recipients', empty: 'No rows.' },
};

const RecipientTags = ({ tags }) => {
  if (!tags?.length) {
    return <span className="camp-cell--muted">—</span>;
  }

  return (
    <div className="campaign-report-tags">
      {tags.map((tag) => (
        <span
          key={tag.id || tag.name}
          className="campaign-report-tag"
          style={{ backgroundColor: tag.color || '#6366f1' }}
        >
          {tag.name}
        </span>
      ))}
    </div>
  );
};

const formatRevenueSummary = (summary) => {
  if (!summary || !(summary.purchases > 0)) return null;
  const single = formatMoneyFromCents(summary.revenue_cents, summary.revenue_currency);
  if (single) return single;
  const by = summary.revenue_by_currency || {};
  const parts = Object.entries(by).map(([cur, cents]) => formatMoneyFromCents(cents, cur) || `${cents} ${cur}`);
  return parts.length ? parts.join(' · ') : null;
};

export default function CampaignReport({
  workspaceId,
  campaignId,
  campaignName,
  themeName: themeNameProp,
  sendingStatus,
  onError,
  // When set (e.g. `newsletters/12/runs/34`), the report reads from this resource
  // instead of `campaigns/{campaignId}`. Used to render newsletter-run reports.
  resourcePath,
  showRelaunch = true,
  showCsvExport = true,
  // Preloaded engagement payload (merged reports). Skips the single-campaign fetch.
  engagementOverride = null,
  mergedCampaignIds = null,
  periodFrom = '',
  periodTo = '',
  periodPdf = false,
  periodResource = 'campaigns',
}) {
  const navigate = useNavigate();
  const [engagement, setEngagement] = useState(engagementOverride);
  const [engagementLoading, setEngagementLoading] = useState(false);
  const [exportingType, setExportingType] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [linkFilter, setLinkFilter] = useState('all');
  const [relaunching, setRelaunching] = useState(false);
  const [relaunchingNonOpeners, setRelaunchingNonOpeners] = useState(false);
  const [recipientType, setRecipientType] = useState(null);
  const [recipientRows, setRecipientRows] = useState([]);
  const [recipientTotal, setRecipientTotal] = useState(0);
  const [recipientLoading, setRecipientLoading] = useState(false);

  const isMerged = Array.isArray(mergedCampaignIds) && mergedCampaignIds.length >= 2;
  const resource = resourcePath || `campaigns/${campaignId}`;
  const hasTarget = !!(engagementOverride || resourcePath || campaignId);
  const canLoadRecipientLists = !isMerged && !periodPdf;
  const periodParams = useMemo(() => reportPeriodParams(periodFrom, periodTo), [periodFrom, periodTo]);
  const periodLabel = formatReportPeriodLabel(periodFrom, periodTo);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const loadEngagement = useCallback(async () => {
    if (engagementOverride) {
      setEngagement(engagementOverride);
      setLinkFilter('all');
      return;
    }
    if (!hasTarget || isMerged) return;
    setEngagementLoading(true);
    setRecipientType(null);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/engagement`,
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
  }, [workspaceId, resource, hasTarget, onError, engagementOverride, isMerged]);

  useEffect(() => {
    if (engagementOverride) {
      setEngagement(engagementOverride);
      setLinkFilter('all');
      return;
    }
    loadEngagement();
  }, [loadEngagement, engagementOverride]);

  const downloadEngagementCsv = async (type, linkUrl = null) => {
    setExportingType(linkUrl ? `clicks:${linkUrl}` : type);
    try {
      const params = { type, ...periodParams };
      if (linkUrl) params.link_url = linkUrl;
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/engagement/export`,
        { headers: headers(), params, responseType: 'blob' }
      );
      const disposition = res.headers['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `report-${type}.csv`;
      downloadBlob(res.data, filename);
    } catch {
      onError?.('Failed to download CSV');
    } finally {
      setExportingType(null);
    }
  };

  const openRecipientList = async (type) => {
    if (!canLoadRecipientLists) {
      downloadEngagementCsv(type);
      return;
    }
    setRecipientType(type);
    setRecipientLoading(true);
    setRecipientRows([]);
    setRecipientTotal(0);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/engagement/recipients`,
        { headers: headers(), params: { type, per_page: 100, ...periodParams } }
      );
      setRecipientRows(res.data?.data || []);
      setRecipientTotal(res.data?.total || 0);
    } catch {
      onError?.(`Could not load ${type} recipients.`);
      setRecipientType(null);
    } finally {
      setRecipientLoading(false);
    }
  };

  const downloadPdf = async () => {
    setExportingPdf(true);
    try {
      let res;
      if (periodPdf) {
        res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/${periodResource}/engagement/period/pdf`,
          { headers: headers(), params: periodParams, responseType: 'blob' }
        );
      } else if (isMerged) {
        res = await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/campaigns/engagement/merge/pdf`,
          { campaign_ids: mergedCampaignIds },
          { headers: headers(), responseType: 'blob' }
        );
      } else {
        res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/${resource}/engagement/pdf`,
          { headers: headers(), responseType: 'blob' }
        );
      }
      const disposition = res.headers['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || 'engagement-report.pdf';
      downloadBlob(res.data, filename);
    } catch {
      onError?.('Failed to download PDF');
    } finally {
      setExportingPdf(false);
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

  const handleRelaunchNonOpeners = async () => {
    let countLabel = 'contacts who received this campaign but didn\'t open it';
    try {
      const countRes = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/non-openers-count`,
        { headers: headers() }
      );
      const n = countRes.data?.recipients;
      if (typeof n === 'number') {
        if (n === 0) {
          onError?.('Everyone who received this campaign has already opened it (or no recipients remain eligible).');
          return;
        }
        countLabel = `${n.toLocaleString()} contact${n === 1 ? '' : 's'} who received this campaign but didn't open it`;
      }
    } catch {
      // Fall through with generic confirm copy if count fails.
    }

    if (!window.confirm(`Resend this design to ${countLabel}? A new campaign will be created and queued for sending.`)) {
      return;
    }

    setRelaunchingNonOpeners(true);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/relaunch`,
        { audience_filter: { engagement: 'not_opened' } },
        { headers: headers() }
      );
      const n = res.data?.recipients;
      if (typeof n === 'number' && n === 0) {
        onError?.('No non-openers remain eligible to receive this email.');
        return;
      }
      // Stay on the report — do not open the 4-step editor.
      window.alert(`Queued non-openers relaunch to ${(n ?? 0).toLocaleString()} recipient${n === 1 ? '' : 's'}.`);
    } catch (e) {
      onError?.(e.response?.data?.message || 'Failed to relaunch to non-openers');
    } finally {
      setRelaunchingNonOpeners(false);
    }
  };

  if (!hasTarget) {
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

  // PDF for newsletter runs is out of scope; only campaign, merge, and date-range paths.
  const showPdfButton = periodPdf || isMerged || (!!campaignId && !resourcePath);
  const themeName = engagement?.theme_name || themeNameProp || null;

  return (
    <div className="campaign-report">
      <div className="camp-card camp-card--full campaign-report__header">
        <div>
          <h3 className="camp-card__title">Engagement report</h3>
          {campaignName && (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{campaignName}</p>
          )}
          {themeName && (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Theme: {themeName}
            </p>
          )}
          {periodLabel && (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Date range: {periodLabel}
            </p>
          )}
          {engagement?.campaigns?.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, color: 'var(--text-muted)' }}>
              {engagement.campaigns.map((c) => (
                <li key={c.id}>
                  {c.name}
                  {c.sent_at ? ` — ${formatDate(c.sent_at)}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {showRelaunch && !isMerged && (
            <>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={handleRelaunch}
                disabled={relaunching || relaunchingNonOpeners || !sendingStatus?.verified}
                title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
              >
                {relaunching ? 'Relaunching…' : '↻ Relaunch'}
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleRelaunchNonOpeners}
                disabled={relaunching || relaunchingNonOpeners || !sendingStatus?.verified}
                title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : 'Resend to contacts who received this campaign but did not open it'}
              >
                {relaunchingNonOpeners ? 'Queuing…' : 'Relaunch to non-openers'}
              </button>
            </>
          )}
          {showPdfButton && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={downloadPdf}
              disabled={exportingPdf || !engagement}
            >
              {exportingPdf ? 'Downloading…' : 'Export PDF'}
            </button>
          )}
          {!isMerged && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={loadEngagement} disabled={engagementLoading}>
              {engagementLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
        </div>
      </div>

      {engagementLoading && !engagement ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Loading report…</p>
        </div>
      ) : engagement ? (
        <div className="campaign-report__grid">
          {engagement.ab && (
            <div className="camp-card camp-card--full" style={{ gridColumn: '1 / -1' }}>
              <h4 className="campaign-report-chart__title">
                {engagement.ab.type === 'send_time' ? 'Send-time A/B test' : 'Subject A/B test'}
              </h4>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 16px' }}>
                {engagement.ab.type === 'send_time'
                  ? `Split: ${engagement.ab.split_percent}% Time A / ${100 - engagement.ab.split_percent}% Time B`
                  : `Split: ${engagement.ab.split_percent}% Subject A / ${100 - engagement.ab.split_percent}% Subject B`}
                {engagement.ab.winner && (
                  <span style={{ marginLeft: 8, color: '#059669', fontWeight: 600 }}>
                    Leading: Variant {engagement.ab.winner.toUpperCase()} (by open rate)
                  </span>
                )}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                {['a', 'b'].map((v) => {
                  const stats = engagement.ab.variants?.[v];
                  const label = engagement.ab.type === 'send_time'
                    ? (v === 'a' ? engagement.ab.send_at_a : engagement.ab.send_at_b)
                    : (v === 'a' ? engagement.ab.subject_a : engagement.ab.subject_b);
                  const formatSendAt = (iso) => {
                    if (!iso) return v === 'a' ? 'Time A (pending)' : 'Time B (pending)';
                    try {
                      return new Date(iso).toLocaleString();
                    } catch {
                      return iso;
                    }
                  };
                  return (
                    <div key={v} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 14 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                        VARIANT {v.toUpperCase()}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10, lineHeight: 1.4 }}>
                        {engagement.ab.type === 'send_time' ? formatSendAt(label) : (label || '—')}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                        Delivered: {stats?.delivered?.toLocaleString() ?? 0}
                      </div>
                      <div style={{ fontSize: 13 }}>Open rate: {pct(stats?.open_rate)}</div>
                      <div style={{ fontSize: 13 }}>Click rate: {pct(stats?.click_rate)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="campaign-report__col campaign-report__col--stats">
            <StatSection
              title="Delivery"
              stats={[
                { label: 'Recipients', value: summary.recipients },
                { label: 'Delivered', value: summary.delivered, sub: pct(summary.delivery_rate) },
                {
                  label: 'Failed',
                  value: summary.failed,
                  color: '#a855f7',
                  onClick: showCsvExport ? () => openRecipientList('failed') : undefined,
                },
                {
                  label: 'Bounced',
                  value: summary.bounced,
                  sub: pct(summary.bounce_rate),
                  color: '#ef4444',
                  onClick: showCsvExport ? () => openRecipientList('bounced') : undefined,
                },
              ]}
            />

            {recipientType && (
              <div className="camp-card camp-card--full">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <h4 className="campaign-report__section-title" style={{ margin: 0 }}>
                    {RECIPIENT_LISTS[recipientType]?.title || 'Recipients'}
                    {recipientTotal ? ` (${recipientTotal.toLocaleString()})` : ''}
                  </h4>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={exportingType === recipientType || !recipientTotal}
                      onClick={() => downloadEngagementCsv(recipientType)}
                    >
                      {exportingType === recipientType ? 'Downloading…' : 'Download CSV'}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRecipientType(null)}>
                      Close
                    </button>
                  </div>
                </div>
                <p style={{ margin: '8px 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                  {recipientType === 'failed'
                    ? 'These addresses never left SES successfully. Fix the address or sending domain, then retry or remove them from the list.'
                    : recipientType === 'bounced'
                      ? 'Hard bounces are suppressed automatically. Soft bounces may recover — clean chronic offenders before the next send.'
                      : 'Tags are the contact’s current tags. A dash means this recipient has no tags.'}
                </p>
                {recipientLoading ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading…</p>
                ) : (
                  <div className="table-wrap">
                    <table className="camp-table">
                      <thead>
                        <tr>
                          <th>Email</th>
                          <th>Tags</th>
                          {recipientType === 'opens' && <th>Opens</th>}
                          {recipientType === 'clicks' && <th>Clicks</th>}
                          {(recipientType === 'failed' || recipientType === 'bounced') && <th>Reason</th>}
                          {(recipientType === 'failed' || recipientType === 'bounced') && <th>Type</th>}
                          {recipientType === 'opens' && <th>Last opened</th>}
                          {recipientType === 'clicks' && <th>Last clicked</th>}
                          {(recipientType === 'unsubscribes' || recipientType === 'spam_reports') && <th>When</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {recipientRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ color: 'var(--text-muted)' }}>
                              {RECIPIENT_LISTS[recipientType]?.empty || 'No rows.'}
                            </td>
                          </tr>
                        ) : recipientRows.map((row) => (
                          <tr key={`${row.email}-${row.occurred_at || row.last_at || ''}`}>
                            <td className="camp-cell">{row.email}</td>
                            <td className="camp-cell">
                              <RecipientTags tags={row.tags} />
                            </td>
                            {(recipientType === 'opens' || recipientType === 'clicks') && (
                              <td className="camp-cell">{Number(row.count || 0).toLocaleString()}</td>
                            )}
                            {(recipientType === 'failed' || recipientType === 'bounced') && (
                              <td className="camp-cell camp-cell--muted" style={{ maxWidth: 320 }}>
                                {row.reason || '—'}
                              </td>
                            )}
                            {(recipientType === 'failed' || recipientType === 'bounced') && (
                              <td className="camp-cell camp-cell--muted">
                                {[row.bounce_type, row.bounce_sub_type].filter(Boolean).join(' / ') || row.status || '—'}
                              </td>
                            )}
                            {recipientType === 'opens' && (
                              <td className="camp-cell camp-cell--muted">{row.last_at ? formatDate(row.last_at) : '—'}</td>
                            )}
                            {recipientType === 'clicks' && (
                              <td className="camp-cell camp-cell--muted">{row.last_at ? formatDate(row.last_at) : '—'}</td>
                            )}
                            {(recipientType === 'unsubscribes' || recipientType === 'spam_reports') && (
                              <td className="camp-cell camp-cell--muted">{row.occurred_at ? formatDate(row.occurred_at) : '—'}</td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {recipientTotal > recipientRows.length && (
                  <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                    Showing the first {recipientRows.length.toLocaleString()} of {recipientTotal.toLocaleString()}. Download the CSV for the full list.
                  </p>
                )}
              </div>
            )}

            <StatSection
              title="Engagement"
              stats={[
                {
                  label: 'Total opens',
                  value: summary.opens,
                  sub: `${summary.unique_opens} unique people`,
                  onClick: showCsvExport ? () => openRecipientList('opens') : undefined,
                },
                {
                  label: 'Total clicks',
                  value: summary.clicks,
                  sub: `${summary.unique_clicks} unique people`,
                  onClick: showCsvExport ? () => openRecipientList('clicks') : undefined,
                },
                { label: 'Click-to-open', value: pct(summary.click_to_open_rate), sub: 'Of people who opened' },
              ]}
            />

            <StatSection
              title="List health"
              stats={[
                {
                  label: 'Unsubscribes',
                  value: summary.unsubscribes,
                  sub: pct(summary.unsubscribe_rate),
                  color: '#fb923c',
                  onClick: showCsvExport ? () => openRecipientList('unsubscribes') : undefined,
                },
                {
                  label: 'Spam reports',
                  value: summary.spam_reports,
                  color: '#f87171',
                  onClick: showCsvExport ? () => openRecipientList('spam_reports') : undefined,
                },
                { label: 'Complaints', value: summary.complained, sub: pct(summary.complaint_rate), color: '#dc2626' },
              ]}
            />

            {(summary.purchases > 0) && (
              <StatSection
                title="Revenue"
                stats={[
                  {
                    label: 'Attributed purchases',
                    value: summary.purchases,
                    sub: 'Last-click within 7 days',
                  },
                  {
                    label: 'Attributed revenue',
                    value: formatRevenueSummary(summary) || '—',
                    sub: summary.revenue_currency
                      ? null
                      : (Object.keys(summary.revenue_by_currency || {}).length > 1 ? 'Mixed currencies' : null),
                  },
                ]}
              />
            )}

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
                {showCsvExport && linkFilter !== 'all' && (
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

            {showCsvExport && (
              <div className="camp-card camp-card--full">
                <h4 className="campaign-report__section-title">Export contacts</h4>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                  Download who opened, clicked, failed, bounced, unsubscribed, or reported spam — one row per contact, including their tags when they have any.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {[
                    { type: 'opens', label: 'Opens CSV', count: summary.unique_opens },
                    { type: 'clicks', label: 'Clicks CSV', count: summary.unique_clicks },
                    { type: 'failed', label: 'Failed CSV', count: summary.failed },
                    { type: 'bounced', label: 'Bounced CSV', count: summary.bounced },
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
            )}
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
