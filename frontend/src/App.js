import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import './App.css';
import CookieConsent from './components/CookieConsent';
import ScrollToHash from './components/ScrollToHash';
import { RequireAuth, RequireRegularAuth } from './components/RequireAuth';

const Homepage       = lazy(() => import('./pages/Homepage'));
const HomepageMotionPreview = lazy(() => import('./pages/HomepageMotionPreview'));
const Demo           = lazy(() => import('./pages/Demo'));
const Login          = lazy(() => import('./pages/Login'));
const Signup         = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword  = lazy(() => import('./pages/ResetPassword'));
const GoogleCallback = lazy(() => import('./pages/GoogleCallback'));
const AcceptInvite     = lazy(() => import('./pages/AcceptInvite'));
const Workspaces     = lazy(() => import('./pages/Workspaces'));
const Contacts       = lazy(() => import('./pages/Contacts'));
const Tags           = lazy(() => import('./pages/Tags'));
const Segments       = lazy(() => import('./pages/Segments'));
const Campaigns      = lazy(() => import('./pages/Campaigns'));
const CampaignEditor = lazy(() => import('./pages/CampaignEditor'));
const Newsletters    = lazy(() => import('./pages/Newsletters'));
const NewsletterEditor = lazy(() => import('./pages/NewsletterEditor'));
const CampaignReports = lazy(() => import('./pages/CampaignReports'));
const NewsletterReports = lazy(() => import('./pages/NewsletterReports'));
const NewsletterRunReport = lazy(() => import('./pages/NewsletterRunReport'));
const TestEmails = lazy(() => import('./pages/TestEmails'));
const TestEmailReports = lazy(() => import('./pages/TestEmailReports'));
const EmailTemplates = lazy(() => import('./pages/EmailTemplates'));
const Profile        = lazy(() => import('./pages/Profile'));
const Billing            = lazy(() => import('./pages/Billing'));
const BillingHistory     = lazy(() => import('./pages/BillingHistory'));
const Subscription       = lazy(() => import('./pages/Subscription'));
const CancelSubscription = lazy(() => import('./pages/CancelSubscription'));
const RefundPolicy       = lazy(() => import('./pages/RefundPolicy'));
const PrivacyPolicy      = lazy(() => import('./pages/PrivacyPolicy'));
const About              = lazy(() => import('./pages/About'));
const EmailCampaigns     = lazy(() => import('./pages/EmailCampaigns'));
const Usage          = lazy(() => import('./pages/Usage'));
const AdminPanel     = lazy(() => import('./pages/AdminPanel'));
const SalesDashboard = lazy(() => import('./pages/SalesDashboard'));
const WorkspaceMembers = lazy(() => import('./pages/WorkspaceMembers'));
const WorkspaceIntegrations = lazy(() => import('./pages/WorkspaceIntegrations'));
const LandingPages = lazy(() => import('./pages/LandingPages'));
const LandingPageEditor = lazy(() => import('./pages/LandingPageEditor'));
const EmailSetup       = lazy(() => import('./pages/EmailSetup'));

const PageLoader = () => (
  <div style={{
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    height: '100vh', color: '#475569', fontSize: 14, gap: 10,
  }}>
    <span style={{
      width: 18, height: 18, border: '2px solid #2563EB',
      borderTopColor: 'transparent', borderRadius: '50%',
      display: 'inline-block', animation: 'spin 0.7s linear infinite',
    }} />
    Loading…
  </div>
);

function App() {
  return (
    <Router>
      <ScrollToHash />
      <CookieConsent />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/"               element={<Homepage />} />
          <Route path="/homepage-preview" element={<HomepageMotionPreview />} />
          <Route path="/demo"           element={<Demo />} />
          <Route path="/login"          element={<Login />} />
          <Route path="/signup"         element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/invite" element={<AcceptInvite />} />
          <Route path="/workspaces" element={<RequireAuth><Workspaces /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/contacts"  element={<RequireAuth><Contacts /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/tags"     element={<RequireAuth><Tags /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/segments" element={<RequireAuth><Segments /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/campaigns" element={<RequireAuth><Campaigns /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/campaigns/:campaignId/edit" element={<RequireAuth><CampaignEditor /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/test-emails" element={<RequireAuth><TestEmails /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/test-emails/reports/:campaignId?" element={<RequireAuth><TestEmailReports /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/test-emails/:campaignId/edit" element={<RequireAuth><CampaignEditor /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/newsletters" element={<RequireAuth><Newsletters /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/edit" element={<RequireAuth><NewsletterEditor /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/reports" element={<RequireAuth><NewsletterReports /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/runs/:runId/report" element={<RequireAuth><NewsletterRunReport /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/reports/:campaignId?" element={<RequireAuth><CampaignReports /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/templates" element={<RequireAuth><EmailTemplates /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/members" element={<RequireAuth><WorkspaceMembers /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/integrations" element={<RequireAuth><WorkspaceIntegrations /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/pages" element={<RequireAuth><LandingPages /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/pages/:pageId/edit" element={<RequireAuth><LandingPageEditor /></RequireAuth>} />
          <Route path="/email-setup" element={<RequireAuth><EmailSetup /></RequireAuth>} />
          <Route path="/workspaces/:workspaceId/email-setup" element={<Navigate to="/email-setup" replace />} />
          <Route path="/profile"  element={<RequireRegularAuth><Profile /></RequireRegularAuth>} />
          <Route path="/sales" element={<RequireRegularAuth><SalesDashboard /></RequireRegularAuth>} />
          <Route path="/usage"    element={<RequireAuth><Usage /></RequireAuth>} />
          <Route path="/billing" element={<Navigate to="/billing/plans" replace />} />
          <Route path="/billing/plans" element={<RequireRegularAuth><Billing /></RequireRegularAuth>} />
          <Route path="/billing/history" element={<RequireRegularAuth><BillingHistory /></RequireRegularAuth>} />
          <Route path="/billing/subscription" element={<RequireRegularAuth><Subscription /></RequireRegularAuth>} />
          <Route path="/billing/cancel" element={<RequireRegularAuth><CancelSubscription /></RequireRegularAuth>} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/about" element={<About />} />
          <Route path="/email-campaigns" element={<EmailCampaigns />} />
          <Route path="/admin/:section?/:tab?" element={<RequireRegularAuth><AdminPanel /></RequireRegularAuth>} />
        </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
