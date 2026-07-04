import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import './App.css';
import CookieConsent from './components/CookieConsent';
import ScrollToHash from './components/ScrollToHash';

// Lazy-load every page so heavy deps (email editor, XLSX, etc.) are only
// downloaded when the user actually navigates to that page.
const Homepage       = lazy(() => import('./pages/Homepage'));
const Demo           = lazy(() => import('./pages/Demo'));
const Login          = lazy(() => import('./pages/Login'));
const Signup         = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword  = lazy(() => import('./pages/ResetPassword'));
const GoogleCallback = lazy(() => import('./pages/GoogleCallback'));
const Workspaces     = lazy(() => import('./pages/Workspaces'));
const Contacts       = lazy(() => import('./pages/Contacts'));
const Tags           = lazy(() => import('./pages/Tags'));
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
const Usage          = lazy(() => import('./pages/Usage'));
const AdminPanel     = lazy(() => import('./pages/AdminPanel'));
const WorkspaceMembers = lazy(() => import('./pages/WorkspaceMembers'));
const WorkspaceIntegrations = lazy(() => import('./pages/WorkspaceIntegrations'));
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
  const token = localStorage.getItem('token');

  return (
    <Router>
      <ScrollToHash />
      <CookieConsent />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/"               element={<Homepage />} />
          <Route path="/demo"           element={<Demo />} />
          <Route path="/login"          element={<Login />} />
          <Route path="/signup"         element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/workspaces" element={token ? <Workspaces /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/contacts"  element={token ? <Contacts />  : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/tags"     element={token ? <Tags />     : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/campaigns" element={token ? <Campaigns /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/campaigns/:campaignId/edit" element={token ? <CampaignEditor /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/test-emails" element={token ? <TestEmails /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/test-emails/reports/:campaignId?" element={token ? <TestEmailReports /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/test-emails/:campaignId/edit" element={token ? <CampaignEditor /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/newsletters" element={token ? <Newsletters /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/edit" element={token ? <NewsletterEditor /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/reports" element={token ? <NewsletterReports /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/newsletters/:newsletterId/runs/:runId/report" element={token ? <NewsletterRunReport /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/reports/:campaignId?" element={token ? <CampaignReports /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/templates" element={token ? <EmailTemplates /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/members" element={token ? <WorkspaceMembers /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/integrations" element={token ? <WorkspaceIntegrations /> : <Navigate to="/login" />} />
          <Route path="/email-setup" element={token ? <EmailSetup /> : <Navigate to="/login" />} />
          <Route path="/workspaces/:workspaceId/email-setup" element={<Navigate to="/email-setup" replace />} />
          <Route path="/profile"  element={token ? <Profile /> : <Navigate to="/login" />} />
          <Route path="/usage"    element={token ? <Usage /> : <Navigate to="/login" />} />
          <Route path="/billing" element={<Navigate to="/billing/plans" replace />} />
          <Route path="/billing/plans" element={token ? <Billing /> : <Navigate to="/login?next=billing/plans" />} />
          <Route path="/billing/history" element={token ? <BillingHistory /> : <Navigate to="/login" />} />
          <Route path="/billing/subscription" element={token ? <Subscription /> : <Navigate to="/login" />} />
          <Route path="/billing/cancel" element={token ? <CancelSubscription /> : <Navigate to="/login" />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/about" element={<About />} />
          <Route path="/admin/:section?/:tab?" element={token ? <AdminPanel /> : <Navigate to="/login" />} />
        </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
