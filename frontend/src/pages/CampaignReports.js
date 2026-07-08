import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import CampaignReport from '../components/CampaignReport';

export default function CampaignReports() {
  const { workspaceId, campaignId: campaignIdParam } = useParams();
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sendingStatus, setSendingStatus] = useState(null);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const sentCampaigns = campaigns
    .filter(c => c.status === 'sent' || ((Number(c.sent_count) || 0) > 0 && c.status === 'sending'))
    .sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at));
  const selectedId = campaignIdParam ? Number(campaignIdParam) : null;
  const selectedCampaign = sentCampaigns.find(c => c.id === selectedId) || null;

  useEffect(() => {
    loadCampaigns();
    loadSendingStatus();
  }, [workspaceId]);

  useEffect(() => {
    if (loading || campaignIdParam) return;
    if (sentCampaigns.length > 0) {
      navigate(`/workspaces/${workspaceId}/reports/${sentCampaigns[0].id}`, { replace: true });
    }
  }, [loading, campaignIdParam, sentCampaigns, workspaceId, navigate]);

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

  const handleCampaignChange = (e) => {
    const id = e.target.value;
    if (id) {
      navigate(`/workspaces/${workspaceId}/reports/${id}`);
    } else {
      navigate(`/workspaces/${workspaceId}/reports`);
    }
  };

  return (
    <Layout title="Reports">
      <div style={{ marginBottom: 20 }}>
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
                {c.sent_at ? ` — ${new Date(c.sent_at).toLocaleDateString()}` : ''}
              </option>
            ))
          )}
        </select>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading campaigns…</p>
      ) : sentCampaigns.length === 0 ? (
        <div className="camp-card camp-card--full">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Send a campaign first, then come back here to see opens, clicks, and link performance.
          </p>
        </div>
      ) : (
        <CampaignReport
          workspaceId={workspaceId}
          campaignId={selectedId}
          campaignName={selectedCampaign?.name}
          sendingStatus={sendingStatus}
          onError={setError}
        />
      )}
    </Layout>
  );
}
