const DEMO_TOKEN_KEY = 'demo_token';
const DEMO_WORKSPACE_KEY = 'demo_workspace';
const DEMO_EXPIRES_KEY = 'demo_expires_at';
const DEMO_SENT_CAMPAIGN_KEY = 'demo_sent_campaign_id';

export function getAuthToken() {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(DEMO_TOKEN_KEY) || localStorage.getItem('token');
}

export function isDemoMode() {
  if (typeof window === 'undefined') return false;
  return Boolean(sessionStorage.getItem(DEMO_TOKEN_KEY));
}

export function getDemoWorkspace() {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(sessionStorage.getItem(DEMO_WORKSPACE_KEY) || 'null');
  } catch {
    return null;
  }
}

export function getDemoSentCampaignId() {
  if (typeof window === 'undefined') return null;
  const id = sessionStorage.getItem(DEMO_SENT_CAMPAIGN_KEY);
  return id ? Number(id) : null;
}

export function startDemoSession({ token, workspace, expiresAt, sentCampaignId }) {
  sessionStorage.setItem(DEMO_TOKEN_KEY, token);
  sessionStorage.setItem(DEMO_WORKSPACE_KEY, JSON.stringify(workspace));
  sessionStorage.setItem(DEMO_EXPIRES_KEY, expiresAt);
  if (sentCampaignId) {
    sessionStorage.setItem(DEMO_SENT_CAMPAIGN_KEY, String(sentCampaignId));
  }
  localStorage.setItem('currentWorkspace', JSON.stringify(workspace));
}

export function exitDemoSession() {
  sessionStorage.removeItem(DEMO_TOKEN_KEY);
  sessionStorage.removeItem(DEMO_WORKSPACE_KEY);
  sessionStorage.removeItem(DEMO_EXPIRES_KEY);
  sessionStorage.removeItem(DEMO_SENT_CAMPAIGN_KEY);
}

export function hasAppAccess() {
  return Boolean(getAuthToken());
}
