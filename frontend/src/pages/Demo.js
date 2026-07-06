import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE as API } from '../config';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useTheme } from '../hooks/useTheme';
import { startDemoSession } from '../utils/authToken';

export default function Demo() {
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const res = await axios.post(`${API}/demo/bootstrap`);
        if (cancelled) return;

        const { token, workspace, expires_at, sent_campaign_id } = res.data;
        startDemoSession({
          token,
          workspace,
          expiresAt: expires_at,
          sentCampaignId: sent_campaign_id,
        });

        navigate(`/workspaces/${workspace.id}/campaigns?demo=1`, { replace: true });
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setError(err?.response?.data?.message || 'Could not start the demo. Please try again.');
      }
    };

    bootstrap();
    return () => { cancelled = true; };
  }, [navigate]);

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={styles.page}>
      <SeoHead
        title="Live demo"
        path="/demo"
        description="Explore a live SwiftCampaign demo — create email campaigns, use the drag-and-drop editor, manage contacts, and view engagement analytics. No signup required."
      />

      <PublicHeader />

      <div style={styles.center}>
        {status === 'loading' && (
          <>
            <div style={styles.spinner} aria-hidden />
            <h1 style={styles.h1}>Loading live demo…</h1>
            <p style={styles.lead}>Setting up a sandbox workspace with real sample data.</p>
          </>
        )}
        {status === 'error' && (
          <>
            <h1 style={styles.h1}>Demo unavailable</h1>
            <p style={styles.lead}>{error}</p>
            <Link to="/signup" style={styles.btnPrimary}>Create a free account</Link>
          </>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: { minHeight: '100vh', background: 'var(--bg-primary, #f8fafc)' },
  center: {
    maxWidth: 480,
    margin: '120px auto',
    padding: '0 24px',
    textAlign: 'center',
  },
  h1: { fontSize: 24, fontWeight: 700, marginBottom: 8, color: 'var(--text-primary, #0f172a)' },
  lead: { fontSize: 15, color: 'var(--text-muted, #64748b)', lineHeight: 1.6, marginBottom: 20 },
  spinner: {
    width: 32,
    height: 32,
    margin: '0 auto 20px',
    border: '3px solid #2563EB',
    borderTopColor: 'transparent',
    borderRadius: '50%',
    animation: 'spin 0.7s linear infinite',
  },
  btnPrimary: {
    display: 'inline-block',
    padding: '12px 20px',
    background: '#2563EB',
    color: '#fff',
    borderRadius: 10,
    fontWeight: 600,
    textDecoration: 'none',
  },
};
