import React, { useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import {
  pct,
  DonutChart,
  FunnelBarChart,
  StatSection,
} from '../components/engagement/EngagementCharts';

const num = (n) => (n == null ? '0' : Number(n).toLocaleString());

export default function NewsletterReports() {
  const { workspaceId, newsletterId } = useParams();
  const navigate = useNavigate();

  const [newsletters, setNewsletters] = useState([]);
  const [engagement, setEngagement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState(null);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const selectedId = newsletterId ? Number(newsletterId) : null;

  useEffect(() => {
    loadNewsletters();
  }, [workspaceId]);

  const loadNewsletters = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/newsletters?per_page=100`,
        { headers: headers() }
      );
      setNewsletters(res.data.data || []);
    } catch {
      setNewsletters([]);
    } finally {
      setLoading(false);
    }
  };

  const loadEngagement = useCallback(async () => {
    if (!selectedId) {
      setEngagement(null);
      return;
    }
    setReportLoading(true);
    setError(null);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${selectedId}/engagement`,
        { headers: headers() }
      );
      setEngagement(res.data);
    } catch {
      setEngagement(null);
      setError('Could not load newsletter report.');
    } finally {
      setReportLoading(false);
    }
  }, [workspaceId, selectedId]);

  useEffect(() => {
    loadEngagement();
  }, [loadEngagement]);

  // Auto-select the first newsletter once loaded.
  useEffect(() => {
    if (loading || newsletterId) return;
    if (newsletters.length > 0) {
      navigate(`/workspaces/${workspaceId}/newsletters/${newsletters[0].id}/reports`, { replace: true });
    }
  }, [loading, newsletterId, newsletters, workspaceId, navigate]);

  const handleChange = (e) => {
    const id = e.target.value;
    if (id) {
      navigate(`/workspaces/${workspaceId}/newsletters/${id}/reports`);
    } else {
      navigate(`/workspaces/${workspaceId}/newsletters`);
    }
  };

  const summary = engagement?.summary;
  const runs = engagement?.runs || [];

  const deliveryStats = summary ? [
    { label: 'Recipients', value: num(summary.recipients) },
    { label: 'Delivered', value: num(summary.delivered), sub: pct(summary.delivery_rate), color: '#22c55e' },
    { label: 'Failed', value: num(summary.failed), color: '#f87171' },
    { label: 'Bounced', value: num(summary.bounced), sub: pct(summary.bounce_rate), color: '#fb923c' },
  ] : [];

  const engagementStats = summary ? [
    { label: 'Opens', value: num(summary.opens), sub: `${num(summary.unique_opens)} unique` },
    { label: 'Clicks', value: num(summary.clicks), sub: `${num(summary.unique_clicks)} unique` },
    { label: 'Click-to-open', value: pct(summary.click_to_open_rate) },
    { label: 'Sends', value: num(summary.runs) },
  ] : [];

  const listHealthStats = summary ? [
    { label: 'Unsubscribes', value: num(summary.unsubscribes), sub: pct(summary.unsubscribe_rate) },
    { label: 'Spam reports', value: num(summary.spam_reports) },
    { label: 'Complaints', value: num(summary.complained), sub: pct(summary.complaint_rate) },
  ] : [];

  const funnelItems = summary ? [
    { label: 'Delivered', rate: summary.delivery_rate, detail: num(summary.delivered), color: '#22c55e' },
    { label: 'Opened', rate: summary.open_rate, detail: num(summary.unique_opens), color: '#3b82f6' },
    { label: 'Clicked', rate: summary.click_rate, detail: num(summary.unique_clicks), color: '#8b5cf6' },
  ] : [];

  const donutSegments = summary ? [
    { label: 'Delivered', value: summary.delivered, color: '#22c55e' },
    { label: 'Bounced', value: summary.bounced, color: '#fb923c' },
    { label: 'Failed', value: summary.failed, color: '#f87171' },
    { label: 'Complaints', value: summary.complained, color: '#ef4444' },
  ] : [];

  return (
    <Layout title="Newsletter Reports">
      <div style={{ marginBottom: 20 }}>
        <label className="luxury-modal-label" htmlFor="report-newsletter-select">Newsletter</label>
        <select
          id="report-newsletter-select"
          className="luxury-modal-input"
          style={{ maxWidth: 480, marginTop: 6 }}
          value={selectedId || ''}
          onChange={handleChange}
          disabled={loading || newsletters.length === 0}
        >
          {newsletters.length === 0 ? (
            <option value="">No newsletters yet</option>
          ) : (
            newsletters.map(n => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))
          )}
        </select>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading newsletters…</p>
      ) : newsletters.length === 0 ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Create a newsletter and let it send first, then come back here to see lifetime opens, clicks, and per-send performance.
          </p>
        </div>
      ) : reportLoading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading report…</p>
      ) : !summary || summary.runs === 0 ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            This newsletter hasn't sent yet. Once it runs (or you use Send Now), its results will appear here.
          </p>
        </div>
      ) : (
        <>
          <StatSection title="Delivery (all sends)" stats={deliveryStats} />
          <StatSection title="Engagement (all sends)" stats={engagementStats} />
          <StatSection title="List health (all sends)" stats={listHealthStats} />

          <div className="campaign-report__charts-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div className="camp-card camp-card--full">
              <h4 className="campaign-report__section-title">Engagement funnel</h4>
              <FunnelBarChart items={funnelItems} />
            </div>
            <div className="camp-card camp-card--full">
              <h4 className="campaign-report__section-title">Delivery breakdown</h4>
              <DonutChart segments={donutSegments} />
            </div>
          </div>

          <div className="camp-card camp-card--full">
            <h4 className="campaign-report__section-title">Sends</h4>
            <table className="camp-table">
              <thead>
                <tr>
                  <th>Send</th>
                  <th>Date</th>
                  <th>Recipients</th>
                  <th>Delivered</th>
                  <th>Opens</th>
                  <th>Clicks</th>
                  <th>Unsub</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {runs.map(run => {
                  const reportUrl = `/workspaces/${workspaceId}/newsletters/${selectedId}/runs/${run.run_id}/report`;
                  return (
                  <tr
                    key={run.run_id}
                    className="camp-row"
                    onClick={() => navigate(reportUrl, { state: { name: run.name } })}
                  >
                    <td className="camp-cell camp-cell--name"><div className="camp-name">{run.name}</div></td>
                    <td className="camp-cell camp-cell--muted">
                      {run.sent_at ? new Date(run.sent_at).toLocaleString() : '—'}
                    </td>
                    <td className="camp-cell camp-cell--muted">{num(run.recipients)}</td>
                    <td className="camp-cell camp-cell--muted">{num(run.delivered)}</td>
                    <td className="camp-cell camp-cell--muted">{num(run.unique_opens)} ({pct(run.open_rate)})</td>
                    <td className="camp-cell camp-cell--muted">{num(run.unique_clicks)} ({pct(run.click_rate)})</td>
                    <td className="camp-cell camp-cell--muted">{num(run.unsubscribes)}</td>
                    <td className="camp-cell" onClick={e => e.stopPropagation()}>
                      <button
                        className="btn btn--secondary btn--sm"
                        onClick={() => navigate(reportUrl, { state: { name: run.name } })}
                      >
                        View report →
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Layout>
  );
}
