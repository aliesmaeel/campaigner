import axios from 'axios';
import { API_BASE as API } from '../config';

/**
 * Passport's OAuth consent page (/oauth/authorize on the API host) needs a web
 * session, but the SPA signs in with a bearer token. After login, exchange the
 * token for a one-time URL that logs the API host's web guard in and lands on
 * the original authorize URL. Used when an AI client connects over MCP.
 */
export const WEB_SESSION_RETURN_KEY = 'web_session_return';

export function isWebSessionReturn(path) {
  return typeof path === 'string' && path.startsWith('/oauth/authorize');
}

export function rememberWebSessionReturn(path) {
  if (!isWebSessionReturn(path)) return;
  try { sessionStorage.setItem(WEB_SESSION_RETURN_KEY, path); } catch { /* ignore */ }
}

export function takeWebSessionReturn() {
  try {
    const value = sessionStorage.getItem(WEB_SESSION_RETURN_KEY);
    sessionStorage.removeItem(WEB_SESSION_RETURN_KEY);
    return isWebSessionReturn(value) ? value : null;
  } catch {
    return null;
  }
}

export async function completeWebSessionReturn(returnPath) {
  const r = await axios.post(
    `${API}/auth/web-session`,
    { return: returnPath },
    { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } },
  );
  window.location.href = r.data.url;
}
