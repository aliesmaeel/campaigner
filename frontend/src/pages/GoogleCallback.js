import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

const GoogleCallback = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const token = params.get('token');
    if (token) {
      localStorage.setItem('token', token);
      navigate('/workspaces', { replace: true });
    } else {
      navigate('/login?google=failed', { replace: true });
    }
  }, [params, navigate]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#475569' }}>
      Signing you in with Google…
    </div>
  );
};

export default GoogleCallback;
