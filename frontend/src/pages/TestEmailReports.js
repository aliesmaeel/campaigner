import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import CampaignReport from '../components/CampaignReport';
import ReportPeriodFilter from '../components/ReportPeriodFilter';
import ReportModeToggle from '../components/ReportModeToggle';
import {
  campaignModeSearch,
  datesModeSearch,
  formatReportPeriodLabel,
  isDatesReportMode,
  readPeriodFromSearch,
  reportPeriodParams,
  searchToQuery,
} from '../utils/reportPeriod';
import { formatDate } from '../utils/dates';

export default function TestEmailReports() {
  const { workspaceId, campaignId: campaignIdParam } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const datesMode = isDatesReportMode(searchParams);
  const { from: periodFrom, to: periodTo } = readPeriodFromSearch(searchParams);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sendingStatus, setSendingStatus] = useState(null);
  const [periodEngagement, setPeriodEngagement] = useState(null);
  const [periodLoading, setPeriodLoading] = useState(false);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const sentItems = items
    .filter(c => c.status === 'sent' || ((Number(c.sent_count) || 0) > 0 && c.status === 'sending'))
    .sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at));
  const selectedId = campaignIdParam ? Number(campaignIdParam) : null;
  const selected = sentItems.find(c => c.id === selectedId) || null;
  const hasPeriod = !!(periodFrom || periodTo);
  const periodLabel = formatReportPeriodLabel(periodFrom, periodTo);

  useEffect(() => {
    loadItems();
    loadSendingStatus();
  }, [workspaceId]);

  useEffect(() => {
    if (datesMode || loading) return;
    if (sentItems.length === 0) return;
    if (campaignIdParam && sentItems.some(c => c.id === Number(campaignIdParam))) return;
    navigate(`/workspaces/${workspaceId}/test-emails/reports/${sentItems[0].id}${searchToQuery(campaignModeSearch(searchParams))}`, { replace: true });
  }, [loading, campaignIdParam, sentItems, workspaceId, navigate, datesMode, searchParams]);

  useEffect(() => {
    if (!datesMode || !hasPeriod) {
      setPeriodEngagement(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setPeriodLoading(true);
      setError(null);
      try {
        const res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/test-emails/engagement/period`,
          { headers: headers(), params: reportPeriodParams(periodFrom, periodTo) }
        );
        if (!cancelled) setPeriodEngagement(res.data);
      } catch (e) {
        if (!cancelled) {
          setPeriodEngagement(null);
          setError(e.response?.data?.message || 'Could not load the date-range report.');
        }
      } finally {
        if (!cancelled) setPeriodLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [datesMode, hasPeriod, periodFrom, periodTo, workspaceId]);

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/test-emails?per_page=100`,
        { headers: headers() }
      );
      setItems(res.data.data || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const loadSendingStatus = async () => {
    try {
      const res = await axios.get(`${API_BASE}/sending-domain`, { headers: headers() });
      setSendingStatus(res.data);
    } catch {
      setSendingStatus(null);
    }
  };

  const handleModeChange = (nextMode) => {
    setError(null);
    if (nextMode === 'dates') {
      navigate(`/workspaces/${workspaceId}/test-emails/reports${searchToQuery(datesModeSearch(searchParams, periodFrom, periodTo))}`);
      return;
    }
    const qs = searchToQuery(campaignModeSearch(searchParams));
    const firstId = sentItems[0]?.id;
    navigate(firstId
      ? `/workspaces/${workspaceId}/test-emails/reports/${firstId}${qs}`
      : `/workspaces/${workspaceId}/test-emails/reports${qs}`);
  };

  const handlePeriodChange = (from, to) => {
    setSearchParams(datesModeSearch(searchParams, from, to), { replace: true });
  };

  const handleChange = (e) => {
    const id = e.target.value;
    const qs = searchToQuery(campaignModeSearch(searchParams));
    if (id) {
      navigate(`/workspaces/${workspaceId}/test-emails/reports/${id}${qs}`);
    } else {
      navigate(`/workspaces/${workspaceId}/test-emails/reports${qs}`);
    }
  };

  const periodTitle = periodLabel
    ? `Date-range report (${periodEngagement?.campaigns?.length || 0} test emails) — ${periodLabel}`
    : 'Date-range report';
  const periodIds = (periodEngagement?.campaigns || []).map((c) => c.id);

  return (
    <Layout title="Test email reports">
      <div className="reports-toolbar">
        <div className="reports-toolbar__row">
          <ReportModeToggle
            mode={datesMode ? 'dates' : 'campaign'}
            onChange={handleModeChange}
            disabled={loading}
            campaignLabel="By test email"
          />
          {!datesMode && (
            <div className="reports-toolbar__field">
              <label className="luxury-modal-label" htmlFor="report-test-email-select">Test email</label>
              <select
                id="report-test-email-select"
                className="luxury-modal-input"
                style={{ maxWidth: 480, marginTop: 6 }}
                value={selectedId || ''}
                onChange={handleChange}
                disabled={loading || sentItems.length === 0}
              >
                {sentItems.length === 0 ? (
                  <option value="">No sent test emails yet</option>
                ) : (
                  sentItems.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.sent_at ? ` — ${formatDate(c.sent_at)}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
          {datesMode && (
            <ReportPeriodFilter
              from={periodFrom}
              to={periodTo}
              onChange={handlePeriodChange}
              disabled={loading || periodLoading}
            />
          )}
        </div>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading test emails…</p>
      ) : datesMode ? (
        !hasPeriod ? (
          <div className="camp-card camp-card--full">
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Choose a start date, an end date, or both to see every test email sent in that window.
            </p>
          </div>
        ) : periodLoading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading date-range report…</p>
        ) : periodEngagement && (periodEngagement.campaigns?.length || 0) > 0 ? (
          <CampaignReport
            workspaceId={workspaceId}
            campaignName={periodTitle}
            engagementOverride={periodEngagement}
            mergedCampaignIds={periodIds}
            sendingStatus={sendingStatus}
            onError={setError}
            showRelaunch={false}
            showCsvExport={false}
            periodFrom={periodFrom}
            periodTo={periodTo}
            periodPdf
            periodResource="test-emails"
          />
        ) : (
          <div className="camp-card camp-card--full">
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              No sent test emails in this date range. Pick a wider window.
            </p>
          </div>
        )
      ) : sentItems.length === 0 ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Send a test email first, then come back here to see opens, clicks, and link performance.
          </p>
        </div>
      ) : (
        <CampaignReport
          workspaceId={workspaceId}
          campaignId={selectedId}
          campaignName={selected?.name}
          sendingStatus={sendingStatus}
          onError={setError}
          resourcePath={`test-emails/${selectedId}`}
          showRelaunch={false}
        />
      )}
    </Layout>
  );
}
