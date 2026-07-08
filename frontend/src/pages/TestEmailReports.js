import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import CampaignReport from '../components/CampaignReport';

export default function TestEmailReports() {
  const { workspaceId, campaignId: campaignIdParam } = useParams();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sendingStatus, setSendingStatus] = useState(null);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  const sentItems = items
    .filter(c => c.status === 'sent' || ((Number(c.sent_count) || 0) > 0 && c.status === 'sending'))
    .sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at));
  const selectedId = campaignIdParam ? Number(campaignIdParam) : null;
  const selected = sentItems.find(c => c.id === selectedId) || null;

  useEffect(() => {
    loadItems();
    loadSendingStatus();
  }, [workspaceId]);

  useEffect(() => {
    if (loading || campaignIdParam) return;
    if (sentItems.length > 0) {
      navigate(`/workspaces/${workspaceId}/test-emails/reports/${sentItems[0].id}`, { replace: true });
    }
  }, [loading, campaignIdParam, sentItems, workspaceId, navigate]);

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

  const handleChange = (e) => {
    const id = e.target.value;
    if (id) {
      navigate(`/workspaces/${workspaceId}/test-emails/reports/${id}`);
    } else {
      navigate(`/workspaces/${workspaceId}/test-emails/reports`);
    }
  };

  return (
    <Layout title="Test email reports">
      <div style={{ marginBottom: 20 }}>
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
                {c.sent_at ? ` — ${new Date(c.sent_at).toLocaleDateString()}` : ''}
              </option>
            ))
          )}
        </select>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Loading test emails…</p>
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
