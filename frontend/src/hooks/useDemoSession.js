import { getAuthToken, isDemoMode, startDemoSession, exitDemoSession, getDemoWorkspace, getDemoSentCampaignId, hasAppAccess } from '../utils/authToken';

export { getAuthToken, isDemoMode, startDemoSession, exitDemoSession, getDemoWorkspace, getDemoSentCampaignId, hasAppAccess };

export function useDemoSession() {
  return {
    isDemo: isDemoMode(),
    workspace: getDemoWorkspace(),
    sentCampaignId: getDemoSentCampaignId(),
    exitDemo: exitDemoSession,
  };
}
