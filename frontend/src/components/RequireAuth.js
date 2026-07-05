import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { hasAppAccess, isDemoMode } from '../utils/authToken';

export function RequireAuth({ children, allowDemo = true }) {
  const location = useLocation();

  if (!hasAppAccess()) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowDemo && isDemoMode()) {
    const ws = JSON.parse(sessionStorage.getItem('demo_workspace') || 'null');
    if (ws?.id) {
      return <Navigate to={`/workspaces/${ws.id}/campaigns?demo=1`} replace />;
    }
    return <Navigate to="/demo" replace />;
  }

  return children;
}

export function RequireRegularAuth({ children }) {
  return <RequireAuth allowDemo={false}>{children}</RequireAuth>;
}
