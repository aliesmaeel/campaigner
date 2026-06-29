import React, { useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import Layout from '../components/Layout';
import CampaignReport from '../components/CampaignReport';

export default function NewsletterRunReport() {
  const { workspaceId, newsletterId, runId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState(null);

  const runName = location.state?.name;

  return (
    <Layout title="Newsletter Send Report">
      <div style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${newsletterId}/reports`)}
        >
          ← Back to newsletter reports
        </button>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      <CampaignReport
        workspaceId={workspaceId}
        campaignId={runId}
        campaignName={runName}
        resourcePath={`newsletters/${newsletterId}/runs/${runId}`}
        showRelaunch={false}
        sendingStatus={null}
        onError={setError}
      />
    </Layout>
  );
}
