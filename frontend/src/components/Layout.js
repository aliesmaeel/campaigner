import React, { useState, useEffect, useRef } from 'react';
import { API_BASE, BACKEND_BASE } from '../config';
import { useNavigate, useLocation, useParams, Link } from 'react-router-dom';
import axios from 'axios';
import { SITE_NAME } from '../constants/site';
import BrandLogo from './BrandLogo';
import OnboardingHost, { resolveTourForHelp } from './OnboardingHost';
import { OnboardingHelpButton } from './OnboardingTour';
import FirstSendChecklist from './FirstSendChecklist';
import SenderHealthBadge from './SenderHealthBadge';
import { FaAddressBook, FaBuilding, FaBars, FaChevronRight, FaChevronDown, FaSun, FaMoon, FaEnvelope, FaPaperPlane, FaRegNewspaper, FaSignOutAlt, FaUserCircle, FaUserShield, FaUsers, FaCreditCard, FaWallet, FaChartBar, FaChartLine, FaFileInvoiceDollar, FaShieldAlt, FaPaintBrush, FaAt, FaHome, FaPlug, FaCog, FaServer, FaTag, FaFilter, FaVial, FaFileAlt, FaSearch, FaGlobe, FaHandshake, FaProjectDiagram, FaHeartbeat } from 'react-icons/fa';
import { useTheme } from '../hooks/useTheme';
import { useWorkspacePermissions } from '../hooks/useWorkspacePermissions';
import { getAuthToken, isDemoMode, exitDemoSession, getDemoWorkspace, getDemoSentCampaignId } from '../utils/authToken';
import { isPaidSubscription, resolveEmailQuota } from '../utils/billingUsage';
import ReportsAssistant from './ReportsAssistant';

const Layout = ({ children, title }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { workspaceId } = useParams();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebarCollapsed') === 'true');
  const [user, setUser] = useState(null);
  const [billing, setBilling] = useState(null);
  const { theme, toggleTheme } = useTheme();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [workspaceCount, setWorkspaceCount] = useState(0);
  const dropdownRef = useRef(null);
  const demoMode = isDemoMode();
  const demoWorkspace = getDemoWorkspace();
  const workspace = demoWorkspace || JSON.parse(localStorage.getItem('currentWorkspace') || 'null');
  const wsId = workspaceId || workspace?.id;
  const sentCampaignId = getDemoSentCampaignId();
  const { can, canAny } = useWorkspacePermissions(user, wsId, workspace);
  const membershipCount = user?.memberships?.length ?? 0;
  const isSalesOnly = !!(user?.is_sales && !user?.is_super_admin && membershipCount === 0);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    axios.get(`${API_BASE}/auth/me`)
      .then(r => setUser(r.data.user ?? r.data)).catch(() => {});
    axios.get(`${API_BASE}/billing/status`)
      .then(r => setBilling(r.data)).catch(() => setBilling(null));
  }, [location.pathname, demoMode]);

  // Sales-only accounts belong on /sales, not the product workspace UI
  useEffect(() => {
    if (!user || !isSalesOnly) return;
    const path = location.pathname;
    const allowed = path === '/sales' || path.startsWith('/profile');
    if (!allowed) {
      navigate('/sales', { replace: true });
    }
  }, [user, isSalesOnly, location.pathname, navigate]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token || demoMode || !/^\/workspaces\/?$/.test(location.pathname)) return;
    axios.get(`${API_BASE}/workspaces`)
      .then((r) => setWorkspaceCount((r.data || []).length))
      .catch(() => setWorkspaceCount(0));
  }, [location.pathname, demoMode]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Presence heartbeat: tell the backend this user has their dashboard open so
  // super admins can see live online status. Pings while the tab is visible and
  // fires a best-effort "offline" beacon when the tab is hidden or closed.
  useEffect(() => {
    const HEARTBEAT_MS = 20000;
    const sendPing = () => {
      const token = getAuthToken();
      if (!token || document.hidden) return;
      fetch(`${API_BASE}/presence/ping`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        keepalive: true,
      }).catch(() => {});
    };
    const sendOffline = () => {
      const token = getAuthToken();
      if (!token) return;
      fetch(`${API_BASE}/presence/offline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        keepalive: true,
      }).catch(() => {});
    };
    const handleVisibility = () => {
      if (document.hidden) sendOffline();
      else sendPing();
    };

    sendPing();
    const interval = setInterval(sendPing, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', sendOffline);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', sendOffline);
    };
  }, []);

  const handleLogout = async () => {
    if (demoMode) {
      exitDemoSession();
      navigate('/');
      return;
    }

    const token = getAuthToken();
    try {
      if (token) {
        await axios.post(`${API_BASE}/auth/logout`, {}, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // Token may already be invalid — still clear local state.
    }

    try {
      // Invalidate Horizon / Pulse web session cookie (same-origin; nginx proxies /admin/queue/*).
      // GET avoids CSRF on the web stack; path is already proxied via nginx ^~ /admin/queue.
      await fetch(`${BACKEND_BASE}/admin/queue/end-monitoring-session`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Best-effort; SPA logout must still proceed.
    }

    localStorage.removeItem('token');
    localStorage.removeItem('currentWorkspace');
    navigate('/login');
  };

  const toggleSidebar = () => {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem('sidebarCollapsed', String(next));
      return next;
    });
  };

  const closeSidebar = () => {
    setCollapsed(true);
    localStorage.setItem('sidebarCollapsed', 'true');
  };

  const NAV_TOUR = {
    Contacts: 'nav-contacts',
    'Email setup': 'nav-email-setup',
    Templates: 'nav-templates',
    Campaigns: 'nav-campaigns',
  };

  const integrationsBase = wsId ? `/workspaces/${wsId}/integrations` : null;
  const settingsChildren = [
    ...(demoMode || canAny('sending.read', 'sending.write') ? [
      { icon: FaAt, label: 'Email setup', path: '/email-setup' },
    ] : []),
    ...(integrationsBase && (demoMode || canAny('integrations.read', 'integrations.write', 'integrations.delete')) ? [
      { icon: FaPlug, label: 'Integrations', path: integrationsBase },
      { icon: FaProjectDiagram, label: 'Automations', path: `${integrationsBase}?section=automate` },
      { icon: FaShieldAlt, label: 'Privacy', path: `${integrationsBase}?section=privacy` },
    ] : []),
  ];

  const navPathMatches = (targetPath) => {
    const [pathPart, queryPart = ''] = targetPath.split('?');
    if (location.pathname !== pathPart && !location.pathname.startsWith(`${pathPart}/`)) {
      return false;
    }
    if (location.pathname !== pathPart) {
      return !queryPart; // nested routes only match bare paths
    }
    const want = new URLSearchParams(queryPart);
    const have = new URLSearchParams(location.search);
    if (pathPart.includes('/integrations')) {
      const wantSection = want.get('section') || 'connect';
      const haveSection = have.get('section') || 'connect';
      return wantSection === haveSection;
    }
    for (const [key, value] of want.entries()) {
      if (have.get(key) !== value) return false;
    }
    return true;
  };

  const sendChildren = wsId ? [
    ...(demoMode || canAny('campaigns.read', 'campaigns.write', 'campaigns.delete', 'campaigns.send') ? [
      { icon: FaEnvelope, label: 'Campaigns', path: `/workspaces/${wsId}/campaigns`, tourKey: NAV_TOUR.Campaigns },
    ] : []),
    ...(demoMode || canAny('newsletters.read', 'newsletters.write', 'newsletters.delete', 'newsletters.send') ? [
      { icon: FaRegNewspaper, label: 'Newsletters', path: `/workspaces/${wsId}/newsletters` },
    ] : []),
    ...(demoMode || canAny('test_emails.read', 'test_emails.write', 'test_emails.delete', 'test_emails.send') ? [
      { icon: FaVial, label: 'Send test email', path: `/workspaces/${wsId}/test-emails` },
    ] : []),
  ] : [];

  const isSendPath = (path) =>
    path.includes('/campaigns') || path.includes('/newsletters') || path.includes('/test-emails');

  const navItems = demoMode ? [
    ...(wsId ? [
      { icon: FaAddressBook, label: 'Contacts', path: `/workspaces/${wsId}/contacts`, tourKey: NAV_TOUR.Contacts },
      { icon: FaTag, label: 'Tags', path: `/workspaces/${wsId}/tags` },
      { icon: FaFilter, label: 'Segments', path: `/workspaces/${wsId}/segments` },
      {
        icon: FaPaperPlane,
        label: 'Send',
        path: `/workspaces/${wsId}/campaigns`,
        tourKey: NAV_TOUR.Campaigns,
        children: sendChildren,
      },
      { icon: FaChartLine, label: 'Reports', path: `/workspaces/${wsId}/reports${sentCampaignId ? `/${sentCampaignId}` : ''}` },
      { icon: FaPaintBrush, label: 'Templates', path: `/workspaces/${wsId}/templates`, tourKey: NAV_TOUR.Templates },
      { icon: FaGlobe, label: 'Pages', path: `/workspaces/${wsId}/pages` },
      { icon: FaUsers, label: 'Members', path: `/workspaces/${wsId}/members` },
    ] : []),
    { icon: FaChartBar, label: 'Plan & usage', path: '/usage' },
    {
      icon: FaCog, label: 'Settings', path: settingsChildren[0].path, tourKey: NAV_TOUR['Email setup'],
      children: settingsChildren,
    },
  ] : isSalesOnly ? [
    { icon: FaHandshake, label: 'Sales', path: '/sales' },
  ] : [
    { icon: FaBuilding, label: 'Workspaces', path: '/workspaces' },
    ...(wsId ? [
      ...(demoMode || can('contacts.read') ? [
        { icon: FaAddressBook, label: 'Contacts',  path: `/workspaces/${wsId}/contacts`,  tourKey: NAV_TOUR.Contacts },
      ] : []),
      ...(demoMode || can('tags.read') ? [
        { icon: FaTag, label: 'Tags', path: `/workspaces/${wsId}/tags` },
      ] : []),
      ...(demoMode || can('segments.read') ? [
        { icon: FaFilter, label: 'Segments', path: `/workspaces/${wsId}/segments` },
      ] : []),
      ...(sendChildren.length > 0 ? [{
        icon: FaPaperPlane,
        label: 'Send',
        path: `/workspaces/${wsId}/campaigns`,
        tourKey: NAV_TOUR.Campaigns,
        children: sendChildren,
      }] : []),
      ...(demoMode || can('reports.read') ? [
        { icon: FaChartLine, label: 'Reports', path: `/workspaces/${wsId}/reports` },
      ] : []),
      ...(demoMode || can('templates.read') ? [
        { icon: FaPaintBrush, label: 'Templates', path: `/workspaces/${wsId}/templates`, tourKey: NAV_TOUR.Templates },
      ] : []),
      ...(demoMode || canAny('pages.read', 'pages.write', 'pages.delete') ? [
        { icon: FaGlobe, label: 'Pages', path: `/workspaces/${wsId}/pages` },
      ] : []),
      ...(demoMode || can('members.read') ? [
        { icon: FaUsers, label: 'Members', path: `/workspaces/${wsId}/members` },
      ] : []),
    ] : []),
    ...(demoMode || canAny('usage.read', 'billing.read') ? [
      { icon: FaChartBar, label: 'Plan & usage', path: '/usage' },
    ] : []),
    ...(demoMode || can('billing.read') ? [{
      icon: FaCreditCard, label: 'Billing', path: '/billing/plans',
      children: [
        { icon: FaCreditCard,        label: 'Plans',               path: '/billing/plans' },
        { icon: FaFileInvoiceDollar, label: 'Invoices',            path: '/billing/history' },
        { icon: FaWallet,            label: 'Manage subscription', path: '/billing/subscription' },
      ],
    }] : []),
    ...(user?.is_sales ? [
      { icon: FaHandshake, label: 'Sales', path: '/sales' },
    ] : []),
    ...(settingsChildren.length > 0 ? [{
      icon: FaCog, label: 'Settings', path: settingsChildren[0].path, tourKey: NAV_TOUR['Email setup'],
      children: settingsChildren,
    }] : []),
    ...(user?.is_super_admin ? [
      {
        icon: FaUserShield, label: 'Admin', path: '/admin/operations',
        children: [
          { icon: FaServer, label: 'Operations', path: '/admin/operations' },
          { icon: FaHeartbeat, label: 'Monitoring', path: '/admin/monitoring' },
          { icon: FaEnvelope, label: 'Contact', path: '/admin/contacts/contact' },
          { icon: FaFileAlt, label: 'Proposal', path: '/admin/contacts/proposal' },
          { icon: FaSearch, label: 'SEO', path: '/admin/marketing/seo' },
          { icon: FaHandshake, label: 'Sales', path: '/admin/sales' },
          { icon: FaFileInvoiceDollar, label: 'Billing & Finance', path: '/admin/billing' },
        ],
      },
    ] : []),
  ];

  const isSettingsPath = (path) => path.startsWith('/email-setup') || path.includes('/integrations');

  // Auto-expand the Billing group when we're on any /billing path
  const [billingOpen, setBillingOpen] = useState(() => location.pathname.startsWith('/billing'));
  useEffect(() => {
    if (location.pathname.startsWith('/billing')) setBillingOpen(true);
  }, [location.pathname]);

  // Auto-expand the Settings group when on email setup or integrations
  const [settingsOpen, setSettingsOpen] = useState(() => isSettingsPath(location.pathname));
  useEffect(() => {
    if (isSettingsPath(location.pathname)) setSettingsOpen(true);
  }, [location.pathname]);

  // Auto-expand the Admin group when on any /admin path
  const [adminOpen, setAdminOpen] = useState(() => location.pathname.startsWith('/admin'));
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) setAdminOpen(true);
  }, [location.pathname]);

  // Auto-expand the Send group when on campaigns, newsletters, or test emails
  const [sendOpen, setSendOpen] = useState(() => isSendPath(location.pathname));
  useEffect(() => {
    if (isSendPath(location.pathname)) setSendOpen(true);
  }, [location.pathname]);

  return (
    <div className={`app-shell${theme === 'dark' ? ' theme-dark' : ''}`}>
      {!collapsed && <div className="sidebar-backdrop" onClick={closeSidebar} aria-hidden="true" />}
      <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}`}>
        <div className="sidebar__brand" onClick={() => navigate(demoMode && wsId ? `/workspaces/${wsId}/campaigns?demo=1` : '/workspaces')} title={SITE_NAME}>
          <BrandLogo size={36} className="sidebar__logo" />
          {!collapsed && <span className="sidebar__brand-name">{SITE_NAME}</span>}
          {!collapsed && (
            <button
              type="button"
              className="sidebar__collapse-btn"
              onClick={(e) => { e.stopPropagation(); toggleSidebar(); }}
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <FaChevronRight style={{ transform: 'rotate(180deg)' }} />
            </button>
          )}
        </div>

        {workspace && (
          <div className="sidebar__workspace">
            <div className="sidebar__ws-dot" />
            {!collapsed && <span className="sidebar__ws-name" title={workspace.name}>{workspace.name}</span>}
          </div>
        )}

        <nav className="sidebar__nav">
          {navItems.map(item => {
            // Group with children — collapsible (Billing, Settings)
            if (item.children) {
              const isBilling = item.label === 'Billing';
              const isSettings = item.label === 'Settings';
              const isAdmin = item.label === 'Admin';
              const isSend = item.label === 'Send';
              const open = isBilling ? billingOpen
                : isSettings ? settingsOpen
                : isAdmin ? adminOpen
                : isSend ? sendOpen
                : true;
              return (
                <React.Fragment key={item.label}>
                  <button
                    className="sidebar__item"
                    onClick={() => {
                      if (collapsed) { navigate(item.path); return; }
                      if (isBilling) setBillingOpen(o => !o);
                      else if (isSettings) setSettingsOpen(o => !o);
                      else if (isAdmin) setAdminOpen(o => !o);
                      else if (isSend) setSendOpen(o => !o);
                    }}
                    title={collapsed ? item.label : undefined}
                    {...(item.tourKey ? { 'data-tour': item.tourKey } : {})}
                  >
                    <item.icon className="sidebar__item-icon" />
                    {!collapsed && <span>{item.label}</span>}
                    {!collapsed && (
                      open
                        ? <FaChevronDown className="sidebar__item-arrow" />
                        : <FaChevronRight className="sidebar__item-arrow" />
                    )}
                  </button>
                  {!collapsed && open && item.children.map(child => {
                    const childActive = navPathMatches(child.path);
                    return (
                      <button
                        key={child.path}
                        className={`sidebar__item${childActive ? ' sidebar__item--active' : ''}`}
                        onClick={() => navigate(child.path)}
                        style={{ paddingLeft: 38 }}
                        {...(child.tourKey ? { 'data-tour': child.tourKey } : {})}
                      >
                        <child.icon className="sidebar__item-icon" style={{ fontSize: 12, opacity: 0.85 }} />
                        <span style={{ fontSize: 13 }}>{child.label}</span>
                      </button>
                    );
                  })}
                </React.Fragment>
              );
            }

            // Leaf item
            const isActive = item.label === 'Reports'
              ? location.pathname.startsWith(`/workspaces/${wsId}/reports`)
              : location.pathname === item.path ||
                (item.path !== '/workspaces' && location.pathname.startsWith(item.path));
            return (
              <button
                key={item.path}
                className={`sidebar__item${isActive ? ' sidebar__item--active' : ''}`}
                onClick={() => navigate(item.path)}
                title={collapsed ? item.label : undefined}
                {...(item.tourKey ? { 'data-tour': item.tourKey } : {})}
              >
                <item.icon className="sidebar__item-icon" />
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar footer — refund policy lives here */}
        <div className="sidebar__footer">
          <button
            className={`sidebar__item${location.pathname === '/refund-policy' ? ' sidebar__item--active' : ''}`}
            onClick={() => navigate('/refund-policy')}
            title={collapsed ? 'Refund policy' : undefined}
            style={{ opacity: 0.85 }}
          >
            <FaShieldAlt className="sidebar__item-icon" />
            {!collapsed && <span style={{ fontSize: 13 }}>Refund policy</span>}
          </button>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar__left">
            <button
              className="topbar__toggle"
              onClick={toggleSidebar}
              title={collapsed ? 'Open sidebar' : 'Close sidebar'}
              aria-label={collapsed ? 'Open sidebar' : 'Close sidebar'}
            >
              {collapsed ? <FaBars /> : <FaChevronRight style={{ transform: 'rotate(180deg)' }} />}
            </button>
            {collapsed && (
              <button
                type="button"
                className="topbar__brand"
                onClick={() => navigate(demoMode && wsId ? `/workspaces/${wsId}/campaigns?demo=1` : '/workspaces')}
                title={SITE_NAME}
                aria-label={SITE_NAME}
              >
                <BrandLogo size={28} className="topbar__brand-logo" />
              </button>
            )}
            <h1 className="topbar__title">{title}</h1>
          </div>
          <div className="topbar__right">
            <SenderHealthBadge enabled={!isSalesOnly && (demoMode || canAny('sending.read', 'sending.write'))} />
            <button
              type="button"
              className="topbar__home-link"
              onClick={() => navigate('/')}
              title="Back to homepage"
            >
              <FaHome />
              <span>Homepage</span>
            </button>
            <OnboardingHelpButton tour={resolveTourForHelp(location.pathname, workspaceCount)} />
            <button className="theme-toggle" onClick={toggleTheme} title="Toggle theme">
              {theme === 'dark' ? <FaSun /> : <FaMoon />}
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <div className="topbar__user-menu" ref={dropdownRef}>
              <button className="topbar__user" onClick={() => setDropdownOpen(o => !o)}>
                <div className="topbar__avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
                <span className="topbar__username">{user?.name || 'User'}</span>
                <FaChevronRight className={`topbar__user-chevron${dropdownOpen ? ' topbar__user-chevron--open' : ''}`} />
              </button>
              {dropdownOpen && (
                <div className="topbar__dropdown">
                  <div className="topbar__dropdown-header">
                    <div className="topbar__dropdown-avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
                    <div>
                      <div className="topbar__dropdown-name">{user?.name || 'User'}</div>
                      <div className="topbar__dropdown-email">{user?.email || ''}</div>
                    </div>
                  </div>
                  <div className="topbar__dropdown-divider" />
                  <button className="topbar__dropdown-item" onClick={() => { setDropdownOpen(false); if (!demoMode) navigate('/profile'); }}>
                    <FaUserCircle /> {demoMode ? 'Demo session' : 'Profile'}
                  </button>
                  <button className="topbar__dropdown-item topbar__dropdown-item--danger" onClick={handleLogout}>
                    <FaSignOutAlt /> {demoMode ? 'Exit demo' : 'Logout'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {demoMode && (
          <div style={demoBanner.bar}>
            <span>
              You&apos;re exploring a live demo — changes aren&apos;t saved.
              {sentCampaignId && wsId && (
                <> Try the <button type="button" style={demoBanner.link} onClick={() => navigate(`/workspaces/${wsId}/reports/${sentCampaignId}?demo=1`)}>Spring Sale report</button> or <button type="button" style={demoBanner.link} onClick={() => navigate(`/workspaces/${wsId}/campaigns/${sentCampaignId}/edit?demo=1`)}>email editor</button>.</>
              )}
            </span>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('/signup')}>
              Create free account
            </button>
          </div>
        )}

        {!demoMode && billing?.usage && (
          <PlanStrip
            billing={billing}
            userId={user?.id}
            onManage={() => navigate('/usage')}
          />
        )}

        <main className="page-body">
          {!demoMode && !isSalesOnly && (
            <FirstSendChecklist enabled={Boolean(user)} />
          )}
          {children}
        </main>
        <OnboardingHost workspaceCount={workspaceCount} />
        <ReportsAssistant
          workspaceId={workspaceId}
          workspaceName={workspaceId ? (workspace?.name || null) : null}
          enabled={!isSalesOnly && Boolean(workspaceId) && (demoMode || can('assistant.use'))}
          readOnlyDemo={demoMode}
        />
      </div>
    </div>
  );
};

/* ---------- plan-usage subheader ---------- */

const paygNudgeStorageKey = (userId) => {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `payg_nudge_dismissed_${userId || 'anon'}_${ym}`;
};

const PlanStrip = ({ billing, userId, onManage }) => {
  const u = billing.usage;
  const planName = billing.plan?.name || u.plan_name || 'Free';
  const isActive = isPaidSubscription(billing.subscription_status);
  const credit = ((billing.available_credit ?? 0) > 0)
    ? billing.available_credit / 100
    : ((billing.customer_balance ?? 0) < 0 ? Math.abs(billing.customer_balance) / 100 : 0);
  const currency = billing.plan?.currency || 'usd';

  const emailQuota = resolveEmailQuota(billing);
  const emailsUsed = emailQuota.used ?? 0;
  const emailsLimit = emailQuota.limit;
  const emailPct = emailsLimit > 0 ? emailsUsed / emailsLimit : 0;
  const isPaidPlan = isActive && (billing.plan?.price_cents ?? 0) > 0;
  const paygOff = !billing.payg?.payg_enabled;
  const eligibleForNudge = isPaidPlan && paygOff && emailsLimit > 0 && emailPct >= 0.8;
  const emailLabel = emailQuota.period === 'billing_period' ? 'Emails' : 'Emails / mo';

  const [nudgeDismissed, setNudgeDismissed] = useState(() => {
    try {
      return localStorage.getItem(paygNudgeStorageKey(userId)) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      setNudgeDismissed(localStorage.getItem(paygNudgeStorageKey(userId)) === '1');
    } catch {
      setNudgeDismissed(false);
    }
  }, [userId]);

  const dismissNudge = () => {
    try {
      localStorage.setItem(paygNudgeStorageKey(userId), '1');
    } catch { /* ignore */ }
    setNudgeDismissed(true);
  };

  const showPaygNudge = eligibleForNudge && !nudgeDismissed;

  return (
    <div>
      <div style={ps.bar}>
        <div style={ps.left}>
          <div style={{ ...ps.pill, ...(isActive ? ps.pillPaid : ps.pillFree) }}>
            <FaCreditCard style={{ fontSize: 11 }} />
            {planName}
            {isActive ? '' : ' · trial'}
          </div>

          {credit > 0 && (
            <button type="button" onClick={onManage} style={ps.creditPill}
              title="Account credit applies automatically to your next invoice">
              <FaWallet style={{ fontSize: 11 }} />
              {symbolFor(currency)}{credit.toFixed(2)} credit
            </button>
          )}
        </div>

        <div style={ps.metrics}>
          <Metric label="Workspaces" used={u.workspaces.used} limit={u.workspaces.limit} />
          <Metric label="Contacts"   used={u.contacts.used}   limit={u.contacts.limit} />
          <Metric label={emailLabel} used={emailsUsed} limit={emailsLimit} />
        </div>

        <button type="button" onClick={onManage} style={ps.manage}>
          Plan & usage <FaChevronRight style={{ fontSize: 10 }} />
        </button>
      </div>

      {showPaygNudge && (
        <div style={ps.nudge} role="status">
          <span style={ps.nudgeText}>
            You’ve used 80%+ of your included emails. Enable Pay-As-You-Go to keep sending past your quota.
          </span>
          <div style={ps.nudgeActions}>
            <Link to="/usage#payg" style={ps.nudgeCta}>
              Enable PAYG
            </Link>
            <button type="button" onClick={dismissNudge} style={ps.nudgeDismiss} aria-label="Dismiss" title="Dismiss">
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const symbolFor = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const Metric = ({ label, used, limit }) => {
  const cap = limit ?? null;
  const unlimited = cap === null;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / cap) * 100));
  const danger = !unlimited && used >= cap;
  const warn   = !unlimited && pct >= 80 && !danger;
  const color  = danger ? '#dc2626' : warn ? '#d97706' : 'var(--accent, #2563EB)';
  return (
    <div style={ps.metric}>
      <div style={ps.metricRow}>
        <span style={ps.metricLabel}>{label}</span>
        <span style={{ ...ps.metricValue, color: danger ? '#dc2626' : 'inherit' }}>
          {used.toLocaleString()}/{unlimited ? '∞' : cap.toLocaleString()}
        </span>
      </div>
      <div style={ps.track}>
        <div style={{
          height: '100%',
          width: unlimited ? '12%' : `${pct}%`,
          background: unlimited ? 'rgba(16,185,129,0.45)' : color,
          borderRadius: 999, transition: 'width 200ms',
        }} />
      </div>
    </div>
  );
};

const ps = {
  bar: {
    display: 'flex', alignItems: 'center', gap: 16,
    padding: '10px 20px',
    borderBottom: '1px solid var(--glass-border)',
    background: 'var(--bg-surface)',
    backdropFilter: 'blur(8px)',
    flexWrap: 'wrap',
  },
  left: { display: 'flex', alignItems: 'center', gap: 8 },
  pill: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
    textTransform: 'capitalize',
  },
  pillPaid: { background: 'rgba(16,185,129,0.15)', color: '#059669', border: '1px solid rgba(16,185,129,0.3)' },
  pillFree: { background: 'rgba(245,158,11,0.15)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' },

  creditPill: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
    background: 'rgba(37,99,235,0.1)', color: 'var(--accent, #2563EB)',
    border: '1px solid rgba(37,99,235,0.25)',
    cursor: 'pointer',
    fontVariantNumeric: 'tabular-nums',
  },

  metrics: {
    flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(120px, 1fr))', gap: 16,
    minWidth: 0,
  },
  metric: { minWidth: 0 },
  metricRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 },
  metricLabel: { fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: 600 },
  metricValue: { fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' },
  track: { height: 4, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' },

  manage: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    background: 'transparent', border: '1px solid var(--border)',
    color: 'var(--text-primary)', cursor: 'pointer',
    padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
  },

  nudge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
    padding: '8px 20px',
    background: 'rgba(245,158,11,0.1)',
    borderBottom: '1px solid rgba(245,158,11,0.28)',
    fontSize: 13,
    color: 'var(--text-primary)',
  },
  nudgeText: { flex: 1, minWidth: 200, lineHeight: 1.4 },
  nudgeActions: { display: 'inline-flex', alignItems: 'center', gap: 8 },
  nudgeCta: {
    display: 'inline-flex',
    alignItems: 'center',
    background: '#b45309',
    color: '#fff',
    border: 'none',
    borderRadius: 8,
    padding: '6px 12px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    textDecoration: 'none',
  },
  nudgeDismiss: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    padding: 0,
    background: 'rgba(180,83,9,0.12)',
    border: '1px solid rgba(180,83,9,0.4)',
    borderRadius: 8,
    color: '#92400e',
    cursor: 'pointer',
    fontSize: 18,
    fontWeight: 700,
    lineHeight: 1,
  },
};

const demoBanner = {
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
    padding: '10px 20px',
    background: 'rgba(37,99,235,0.08)',
    borderBottom: '1px solid rgba(37,99,235,0.2)',
    fontSize: 13,
    color: 'var(--text-primary)',
  },
  link: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: '#2563EB',
    fontWeight: 600,
    cursor: 'pointer',
    textDecoration: 'underline',
  },
};

export default Layout;
