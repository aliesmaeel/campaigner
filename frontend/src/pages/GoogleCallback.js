import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE as API } from '../config';
import { takeWebSessionReturn, completeWebSessionReturn } from '../utils/webSession';

const GoogleCallback = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      navigate('/login?google=failed', { replace: true });
      return;
    }

    localStorage.setItem('token', token);

    const returnTo = takeWebSessionReturn();
    if (returnTo) {
      completeWebSessionReturn(returnTo).catch(() => navigate('/workspaces', { replace: true }));
      return;
    }

    axios.get(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        const profile = r.data?.user ?? r.data;
        navigate(profile?.is_sales ? '/sales' : '/workspaces', { replace: true });
      })
      .catch(() => {
        navigate('/workspaces', { replace: true });
      });
  }, [params, navigate]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#475569' }}>
      Signing you in with Google…
    </div>
  );
};

export default GoogleCallback;
