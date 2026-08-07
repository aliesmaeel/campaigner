/** CRA bakes REACT_APP_API_URL at build time. Runtime fallback avoids localhost on production. */
const devApi = 'http://localhost:8000/api';
const prodApi =
  typeof window !== 'undefined'
    ? `${window.location.origin}/api`
    : '/api';

export const API_BASE =
  process.env.REACT_APP_API_URL ||
  (typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
    ? devApi
    : prodApi);

export const BACKEND_BASE = API_BASE.replace(/\/api\/?$/, '');
export const HORIZON_URL = `${BACKEND_BASE}/horizon`;
export const PULSE_URL = `${BACKEND_BASE}/pulse`;
