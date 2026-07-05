import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import axios from 'axios';
import { API_BASE as API } from '../config';
import PublicHeader from '../components/PublicHeader';

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');

  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Invalid invitation link.');
      return;
    }

    const authToken = localStorage.getItem('token');
    if (!authToken) {
      localStorage.setItem('pending_invite_token', token);
      navigate(`/login?next=${encodeURIComponent(`/invite?token=${token}`)}`, { replace: true });
      return;
    }

    const accept = async () => {
      try {
        await axios.post(
          `${API}/workspaces/invitations/accept`,
          { token },
          { headers: { Authorization: `Bearer ${authToken}` } },
        );
        localStorage.removeItem('pending_invite_token');
        setStatus('success');
        setMessage('You have joined the workspace.');
        setTimeout(() => navigate('/workspaces', { replace: true }), 1500);
      } catch (err) {
        setStatus('error');
        setMessage(err?.response?.data?.message || 'Could not accept invitation.');
      }
    };

    accept();
  }, [token, navigate]);

  return (
    <div className="public-shell" style={{ minHeight: '100vh', background: 'var(--bg-primary, #f8fafc)' }}>
      <PublicHeader />
      <div style={{ maxWidth: 480, margin: '80px auto', padding: '0 24px', textAlign: 'center' }}>
        {status === 'loading' && <p style={{ color: 'var(--text-muted)' }}>Accepting invitation…</p>}
        {status === 'success' && (
          <>
            <h1 style={{ fontSize: 22, marginBottom: 8 }}>Welcome aboard</h1>
            <p style={{ color: 'var(--text-muted)' }}>{message}</p>
          </>
        )}
        {status === 'error' && (
          <>
            <h1 style={{ fontSize: 22, marginBottom: 8 }}>Invitation problem</h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>{message}</p>
            <Link to="/workspaces" style={{ color: '#6366f1' }}>Go to workspaces</Link>
          </>
        )}
      </div>
    </div>
  );
}
