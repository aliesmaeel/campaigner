import React, { useState, useEffect, useMemo } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import CampaignReport from '../components/CampaignReport';
import ReportPeriodFilter from '../components/ReportPeriodFilter';
import ReportModeToggle from '../components/ReportModeToggle';
import { getAuthToken } from '../utils/authToken';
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

export default function CampaignReports() {
  const { workspaceId, campaignId: campaignIdParam } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const datesMode = isDatesReportMode(searchParams);
  const { from: periodFrom, to: periodTo } = readPeriodFromSearch(searchParams);
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sendingStatus, setSendingStatus] = useState(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedMergeIds, setSelectedMergeIds] = useState([]);
  const [mergedEngagement, setMergedEngagement] = useState(null);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [viewingMerged, setViewingMerged] = useState(false);
  const [periodEngagement, setPeriodEngagement] = useState(null);
  const [periodLoading, setPeriodLoading] = useState(false);

  const token = () => getAuthToken() || localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const sentCampaigns = campaigns
    .filter(c => c.status === 'sent' || ((Number(c.sent_count) || 0) > 0 && c.status === 'sending'))
    .sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at));
  const selectedId = campaignIdParam ? Number(campaignIdParam) : null;
  const selectedCampaign = sentCampaigns.find(c => c.id === selectedId) || null;
  const hasPeriod = !!(periodFrom || periodTo);
  const periodLabel = formatReportPeriodLabel(periodFrom, periodTo);

  const mergeAnchorFingerprint = useMemo(() => {
    if (selectedMergeIds.length === 0) return null;
    const first = sentCampaigns.find(c => c.id === selectedMergeIds[0]);
    return first?.content_fingerprint || null;
  }, [selectedMergeIds, sentCampaigns]);

  useEffect(() => {
    loadCampaigns();
    loadSendingStatus();
  }, [workspaceId]);

  useEffect(() => {
    if (datesMode || loading || mergeMode || viewingMerged) return;
    if (sentCampaigns.length === 0) return;
    if (campaignIdParam && sentCampaigns.some(c => c.id === Number(campaignIdParam))) return;
    navigate(`/workspaces/${workspaceId}/reports/${sentCampaigns[0].id}${searchToQuery(campaignModeSearch(searchParams))}`, { replace: true });
  }, [loading, campaignIdParam, sentCampaigns, workspaceId, navigate, mergeMode, viewingMerged, datesMode, searchParams]);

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
          `${API_BASE}/workspaces/${workspaceId}/campaigns/engagement/period`,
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

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns?per_page=100`,
        { headers: headers() }
      );
      setCampaigns(res.data.data || []);
    } catch {
      setCampaigns([]);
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
    setMergeMode(false);
    setSelectedMergeIds([]);
    setMergedEngagement(null);
    setViewingMerged(false);
    setError(null);
    if (nextMode === 'dates') {
      navigate(`/workspaces/${workspaceId}/reports${searchToQuery(datesModeSearch(searchParams, periodFrom, periodTo))}`);
      return;
    }
    const qs = searchToQuery(campaignModeSearch(searchParams));
    const firstId = sentCampaigns[0]?.id;
    navigate(firstId
      ? `/workspaces/${workspaceId}/reports/${firstId}${qs}`
      : `/workspaces/${workspaceId}/reports${qs}`);
  };

  const handlePeriodChange = (from, to) => {
    setSearchParams(datesModeSearch(searchParams, from, to), { replace: true });
  };

  const handleCampaignChange = (e) => {
    const id = e.target.value;
    const qs = searchToQuery(campaignModeSearch(searchParams));
    if (id) {
      navigate(`/workspaces/${workspaceId}/reports/${id}${qs}`);
    } else {
      navigate(`/workspaces/${workspaceId}/reports${qs}`);
    }
  };

  const exitMergeMode = () => {
    setMergeMode(false);
    setSelectedMergeIds([]);
    setMergedEngagement(null);
    setViewingMerged(false);
    setError(null);
  };

  const toggleMergeId = (id, fingerprint) => {
    setViewingMerged(false);
    setMergedEngagement(null);
    setSelectedMergeIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length === 0) {
        if (!fingerprint) {
          setError('This campaign has no email design and cannot be merged.');
          return prev;
        }
        setError(null);
        return [id];
      }
      const anchor = sentCampaigns.find((c) => c.id === prev[0]);
      if (!fingerprint || fingerprint !== anchor?.content_fingerprint) {
        setError('Only campaigns with the same email design can be merged.');
        return prev;
      }
      setError(null);
      return [...prev, id];
    });
  };

  const isMergeSelectable = (campaign) => {
    if (!campaign.content_fingerprint) return false;
    if (selectedMergeIds.length === 0) return true;
    return campaign.content_fingerprint === mergeAnchorFingerprint;
  };

  const loadMergedReport = async () => {
    if (selectedMergeIds.length < 2) return;
    setMergeLoading(true);
    setError(null);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/engagement/merge`,
        { campaign_ids: selectedMergeIds },
        { headers: headers() }
      );
      setMergedEngagement(res.data);
      setViewingMerged(true);
    } catch (e) {
      setMergedEngagement(null);
      setViewingMerged(false);
      setError(e.response?.data?.message || 'Could not merge campaign reports.');
    } finally {
      setMergeLoading(false);
    }
  };

  const mergedTitle = viewingMerged && mergedEngagement
    ? `Merged report (${mergedEngagement.campaigns?.length || selectedMergeIds.length} campaigns)`
    : null;
  const periodTitle = periodLabel
    ? `Date-range report (${periodEngagement?.campaigns?.length || 0} campaigns) — ${periodLabel}`
    : 'Date-range report';
  const periodIds = (periodEngagement?.campaigns || []).map((c) => c.id);

  return (
    <Layout title="Reports">
      <div className="reports-toolbar">
        <div className="reports-toolbar__row">
          <ReportModeToggle
            mode={datesMode ? 'dates' : 'campaign'}
            onChange={handleModeChange}
            disabled={loading}
          />
          {!datesMode && !mergeMode && (
            <>
              <div className="reports-toolbar__field">
                <label className="luxury-modal-label" htmlFor="report-campaign-select">Campaign</label>
                <select
                  id="report-campaign-select"
                  className="luxury-modal-input"
                  style={{ maxWidth: 480, marginTop: 6 }}
                  value={selectedId || ''}
                  onChange={handleCampaignChange}
                  disabled={loading || sentCampaigns.length === 0}
                >
                  {sentCampaigns.length === 0 ? (
                    <option value="">No sent campaigns yet</option>
                  ) : (
                    sentCampaigns.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.design_theme_name ? ` · ${c.design_theme_name}` : ''}
                        {c.sent_at ? ` — ${formatDate(c.sent_at)}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={loading || sentCampaigns.length < 2}
                onClick={() => {
                  setMergeMode(true);
                  setSelectedMergeIds([]);
                  setMergedEngagement(null);
                  setViewingMerged(false);
                  setError(null);
                }}
              >
                Merge campaigns
              </button>
            </>
          )}
          {datesMode && (
            <ReportPeriodFilter
              from={periodFrom}
              to={periodTo}
              onChange={handlePeriodChange}
              disabled={loading || periodLoading}
            />
          )}
          {mergeMode && (
            <div className="reports-merge-bar">
              <div>
                <div className="reports-merge-bar__title">Merge campaigns</div>
                <p className="reports-merge-bar__hint">
                  Select 2+ campaigns that share the same email design. Only matching designs stay selectable after your first pick.
                </p>
              </div>
              <div className="reports-merge-bar__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={selectedMergeIds.length < 2 || mergeLoading}
                  onClick={loadMergedReport}
                >
                  {mergeLoading ? 'Merging…' : `View merged report (${selectedMergeIds.length})`}
                </button>
                <button type="button" className="btn btn--secondary btn--sm" onClick={exitMergeMode}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {mergeMode && (
          <div className="reports-merge-list">
            {sentCampaigns.map((c) => {
              const checked = selectedMergeIds.includes(c.id);
              const selectable = isMergeSelectable(c);
              const disabled = !checked && !selectable;
              return (
                <label
                  key={c.id}
                  className={`reports-merge-item${checked ? ' reports-merge-item--selected' : ''}${disabled ? ' reports-merge-item--disabled' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleMergeId(c.id, c.content_fingerprint)}
                  />
                  <span className="reports-merge-item__body">
                    <span className="reports-merge-item__name">{c.name}</span>
                    <span className="reports-merge-item__meta">
                      {c.sent_at ? formatDate(c.sent_at) : 'No send date'}
                      {c.design_theme_name ? ` · ${c.design_theme_name}` : ''}
                      {!c.content_fingerprint ? ' · No design' : ''}
                      {disabled && c.content_fingerprint ? ' · Different design' : ''}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading campaigns…</p>
      ) : datesMode ? (
        !hasPeriod ? (
          <div className="camp-card camp-card--full">
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Choose a start date, an end date, or both to see every campaign sent in that window.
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
          />
        ) : (
          <div className="camp-card camp-card--full">
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              No sent campaigns in this date range. Pick a wider window.
            </p>
          </div>
        )
      ) : sentCampaigns.length === 0 ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Send a campaign first, then come back here to see opens, clicks, and link performance.
          </p>
        </div>
      ) : viewingMerged && mergedEngagement ? (
        <CampaignReport
          workspaceId={workspaceId}
          campaignName={mergedTitle}
          engagementOverride={mergedEngagement}
          mergedCampaignIds={selectedMergeIds}
          sendingStatus={sendingStatus}
          onError={setError}
          showRelaunch={false}
          showCsvExport={false}
        />
      ) : !mergeMode ? (
        <CampaignReport
          workspaceId={workspaceId}
          campaignId={selectedId}
          campaignName={selectedCampaign?.name}
          themeName={selectedCampaign?.design_theme_name}
          sendingStatus={sendingStatus}
          onError={setError}
        />
      ) : (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {selectedMergeIds.length < 2
              ? 'Select at least two campaigns with the same design, then view the merged report.'
              : 'Ready — click “View merged report” to see combined metrics.'}
          </p>
        </div>
      )}
    </Layout>
  );
}
