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
import { useTheme } from '../hooks/useTheme';
import { useWorkspacePermissions } from '../hooks/useWorkspacePermissions';
import { getAuthToken, isDemoMode, exitDemoSession, getDemoWorkspace, getDemoSentCampaignId } from '../utils/authToken';
import { isPaidSubscription, resolveEmailQuota } from '../utils/billingUsage';
import ReportsAssistant from './ReportsAssistant';
import { Callout, Progress } from './adminlte';
import {
  buildDashboardNav,
  navPathMatches,
  isSendPath,
  isContactsPath,
  isDesignPath,
  isSettingsPath,
  isNavItemActive,
} from '../constants/dashboardNav';

import 'admin-lte/dist/css/adminlte.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import '../styles/adminlte-compat.css';

const BODY_BASE = ['layout-fixed', 'sidebar-expand-lg', 'bg-body-tertiary', 'sidebar-mini'];

/**
 * Keeps the dashboard body classes and Bootstrap theme attribute applied while
 * `active` is true. Full-screen editors unmount <Layout>, which would otherwise
 * strip them and make dashboard modals fall back to the public glass style.
 */
export function useDashboardChrome(active) {
  const { theme } = useTheme();

  useEffect(() => {
    if (!active) return undefined;
    const body = document.body;
    const html = document.documentElement;
    BODY_BASE.forEach((c) => body.classList.add(c));
    return () => {
      BODY_BASE.forEach((c) => body.classList.remove(c));
      html.removeAttribute('data-bs-theme');
      html.style.colorScheme = '';
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    document.documentElement.setAttribute('data-bs-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, [active, theme]);
}

const Layout = ({ children, title }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { workspaceId } = useParams();
  const [collapsed, setCollapsed] = useState(() => {
    const stored = localStorage.getItem('sidebarCollapsed');
    if (stored !== null) return stored === 'true';
    return typeof window !== 'undefined' && window.innerWidth < 992;
  });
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

  // Profile edits (photo, name) announce themselves so the header follows without a reload.
  useEffect(() => {
    const onUserChange = (e) => { if (e.detail) setUser(e.detail); };
    window.addEventListener('userchange', onUserChange);
    return () => window.removeEventListener('userchange', onUserChange);
  }, []);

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

  useEffect(() => {
    const body = document.body;
    const html = document.documentElement;
    BODY_BASE.forEach((c) => body.classList.add(c));
    html.setAttribute('data-bs-theme', theme);
    html.style.colorScheme = theme;
    try { localStorage.setItem('lte-theme', theme); } catch { /* ignore */ }

    return () => {
      BODY_BASE.forEach((c) => body.classList.remove(c));
      body.classList.remove('sidebar-collapse', 'sidebar-open');
      html.removeAttribute('data-bs-theme');
      html.style.colorScheme = '';
    };
    // theme is synced in the effect below; mount/unmount only here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-bs-theme', theme);
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('lte-theme', theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    const applySidebarClasses = () => {
      const body = document.body;
      const isDesktop = window.matchMedia('(min-width: 992px)').matches;
      if (collapsed) {
        body.classList.add('sidebar-collapse');
        body.classList.remove('sidebar-open');
      } else {
        body.classList.remove('sidebar-collapse');
        if (isDesktop) body.classList.remove('sidebar-open');
        else body.classList.add('sidebar-open');
      }
    };
    applySidebarClasses();
    window.addEventListener('resize', applySidebarClasses);
    return () => window.removeEventListener('resize', applySidebarClasses);
  }, [collapsed]);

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

  const toggleSidebar = (e) => {
    e?.preventDefault();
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

  const brandPath = demoMode && wsId ? `/workspaces/${wsId}/campaigns?demo=1` : '/workspaces';

  const navItems = buildDashboardNav({
    demoMode, isSalesOnly, wsId, sentCampaignId, can, canAny, user,
  });

  const [billingOpen, setBillingOpen] = useState(() => location.pathname.startsWith('/billing'));
  useEffect(() => {
    if (location.pathname.startsWith('/billing')) setBillingOpen(true);
  }, [location.pathname]);

  const [settingsOpen, setSettingsOpen] = useState(() => isSettingsPath(location.pathname));
  useEffect(() => {
    if (isSettingsPath(location.pathname)) setSettingsOpen(true);
  }, [location.pathname]);

  const [adminOpen, setAdminOpen] = useState(() => location.pathname.startsWith('/admin'));
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) setAdminOpen(true);
  }, [location.pathname]);

  const [sendOpen, setSendOpen] = useState(() => isSendPath(location.pathname));
  useEffect(() => {
    if (isSendPath(location.pathname)) setSendOpen(true);
  }, [location.pathname]);

  const [contactsOpen, setContactsOpen] = useState(() => isContactsPath(location.pathname));
  useEffect(() => {
    if (isContactsPath(location.pathname)) setContactsOpen(true);
  }, [location.pathname]);

  const [designOpen, setDesignOpen] = useState(() => isDesignPath(location.pathname));
  useEffect(() => {
    if (isDesignPath(location.pathname)) setDesignOpen(true);
  }, [location.pathname]);

  const groupOpen = {
    contacts: contactsOpen,
    send: sendOpen,
    design: designOpen,
    billing: billingOpen,
    settings: settingsOpen,
    admin: adminOpen,
  };
  const setGroupOpen = {
    contacts: setContactsOpen,
    send: setSendOpen,
    design: setDesignOpen,
    billing: setBillingOpen,
    settings: setSettingsOpen,
    admin: setAdminOpen,
  };

  const breadcrumbHome = wsId ? `/workspaces/${wsId}/campaigns` : '/workspaces';

  return (
    <div className="app-wrapper">
      <nav className="app-header navbar navbar-expand bg-body">
        <div className="container-fluid">
          <ul className="navbar-nav">
            <li className="nav-item">
              <a
                className="nav-link"
                href="#sidebar"
                role="button"
                onClick={toggleSidebar}
                title={collapsed ? 'Open sidebar' : 'Close sidebar'}
                aria-label={collapsed ? 'Open sidebar' : 'Close sidebar'}
              >
                <i className="bi bi-list" />
              </a>
            </li>
            <li className="nav-item d-none d-md-block">
              <span className="nav-link fw-semibold">{title}</span>
            </li>
          </ul>
          <ul className="navbar-nav ms-auto">
            <li className="nav-item d-none d-lg-flex align-items-center">
              <SenderHealthBadge enabled={!isSalesOnly && (demoMode || canAny('sending.read', 'sending.write'))} />
            </li>
            <li className="nav-item">
              <button
                type="button"
                className="nav-link"
                onClick={() => navigate('/')}
                title="Homepage"
                aria-label="Homepage"
              >
                <i className="bi bi-house" />
              </button>
            </li>
            <li className="nav-item d-flex align-items-center">
              <OnboardingHelpButton tour={resolveTourForHelp(location.pathname, workspaceCount)} />
            </li>
            <li className="nav-item">
              <button
                type="button"
                className="nav-link"
                onClick={toggleTheme}
                title="Toggle theme"
              >
                <i className={`bi ${theme === 'dark' ? 'bi-sun' : 'bi-moon'} me-1`} />
                <span className="d-none d-md-inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
            </li>
            <li className="nav-item dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="nav-link navbar-user-toggle"
                onClick={() => setDropdownOpen((o) => !o)}
                aria-expanded={dropdownOpen}
              >
                {user?.avatar_url
                  ? <img className="navbar-user-avatar" src={user.avatar_url} alt="" />
                  : <span className="navbar-user-avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</span>}
                <span className="d-none d-md-inline">{user?.name || 'User'}</span>
              </button>
              {dropdownOpen && (
                <ul className="dropdown-menu dropdown-menu-end show" style={{ display: 'block', right: 0, left: 'auto' }}>
                  <li>
                    <div className="dropdown-header">
                      <div className="fw-semibold">{user?.name || 'User'}</div>
                      <div className="small text-body-secondary text-truncate" style={{ maxWidth: 180 }}>{user?.email || ''}</div>
                    </div>
                  </li>
                  <li><hr className="dropdown-divider" /></li>
                  <li>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => { setDropdownOpen(false); if (!demoMode) navigate('/profile'); }}
                    >
                      <i className="bi bi-person-circle me-2" />
                      {demoMode ? 'Demo session' : 'Profile'}
                    </button>
                  </li>
                  <li>
                    <button type="button" className="dropdown-item text-danger" onClick={handleLogout}>
                      <i className="bi bi-box-arrow-right me-2" />
                      {demoMode ? 'Exit demo' : 'Logout'}
                    </button>
                  </li>
                </ul>
              )}
            </li>
          </ul>
        </div>
      </nav>

      <aside className="app-sidebar bg-body-secondary shadow" data-bs-theme="dark">
        <div className="sidebar-brand">
          <Link to={brandPath} className="brand-link" title={SITE_NAME}>
            <BrandLogo size={36} className="brand-logo-wordmark" />
            <BrandLogo variant="icon" size={32} className="brand-logo-icon" />
          </Link>
        </div>
        <div className="sidebar-wrapper">
          {workspace && (
            <div className="sidebar-workspace">
              <span className="sidebar-workspace__dot" />
              <span className="sidebar-workspace__name" title={workspace.name}>{workspace.name}</span>
            </div>
          )}
          <nav className="mt-2">
            <ul className="nav sidebar-menu flex-column" role="menu">
              {navItems.map((item) => {
                if (item.children) {
                  const open = groupOpen[item.group] ?? true;
                  return (
                    <li key={item.label} className={`nav-item${open ? ' menu-open' : ''}`}>
                      <a
                        href={item.path}
                        className="nav-link nav-sidebar-link"
                        onClick={(e) => {
                          e.preventDefault();
                          if (collapsed) {
                            navigate(item.path);
                            return;
                          }
                          setGroupOpen[item.group]?.((v) => !v);
                        }}
                        title={item.label}
                        {...(item.tourKey ? { 'data-tour': item.tourKey } : {})}
                      >
                        <i className={`nav-icon bi ${item.icon}`} />
                        <p>
                          {item.label}
                          <i className="nav-arrow bi bi-chevron-right" />
                        </p>
                      </a>
                      <ul className="nav nav-treeview">
                        {item.children.map((child) => {
                          const childActive = navPathMatches(location, child.path);
                          return (
                            <li key={child.path} className="nav-item">
                              <Link
                                to={child.path}
                                className={`nav-link${childActive ? ' active' : ''}`}
                                {...(child.tourKey ? { 'data-tour': child.tourKey } : {})}
                              >
                                <i className={`nav-icon bi ${child.icon}`} />
                                <p>{child.label}</p>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                }

                const active = isNavItemActive(item, location, wsId);
                return (
                  <li key={item.path} className="nav-item">
                    <Link
                      to={item.path}
                      className={`nav-link${active ? ' active' : ''}`}
                      title={item.label}
                      {...(item.tourKey ? { 'data-tour': item.tourKey } : {})}
                    >
                      <i className={`nav-icon bi ${item.icon}`} />
                      <p>{item.label}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </aside>

      <div className="sidebar-overlay" onClick={closeSidebar} aria-hidden="true" />

      <main className="app-main">
        {!demoMode && billing?.usage && (
          <PlanStrip
            billing={billing}
            onManage={() => navigate('/usage')}
          />
        )}
        <div className="app-content-header">
          <div className="container-fluid">
            <div className="row">
              <div className="col-sm-6">
                <h3 className="mb-0">{title}</h3>
              </div>
              <div className="col-sm-6">
                <ol className="breadcrumb float-sm-end">
                  <li className="breadcrumb-item">
                    <Link to={breadcrumbHome}>Home</Link>
                  </li>
                  <li className="breadcrumb-item active" aria-current="page">{title}</li>
                </ol>
              </div>
            </div>
          </div>
        </div>

        {demoMode && (
          <div className="container-fluid">
            <Callout theme="info" title="Live demo">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 demo-banner">
                <span>
                  You&apos;re exploring a live demo — changes aren&apos;t saved.
                  {sentCampaignId && wsId && (
                    <>
                      {' '}Try the{' '}
                      <button type="button" className="link-btn" onClick={() => navigate(`/workspaces/${wsId}/reports/${sentCampaignId}?demo=1`)}>
                        Spring Sale report
                      </button>
                      {' '}or{' '}
                      <button type="button" className="link-btn" onClick={() => navigate(`/workspaces/${wsId}/campaigns/${sentCampaignId}/edit?demo=1`)}>
                        email editor
                      </button>.
                    </>
                  )}
                </span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/signup')}>
                  Create free account
                </button>
              </div>
            </Callout>
          </div>
        )}

        {!demoMode && billing?.usage && (
          <PaygNudge billing={billing} userId={user?.id} />
        )}

        <div className="app-content">
          <div className="container-fluid">
            {!demoMode && !isSalesOnly && (
              <FirstSendChecklist enabled={Boolean(user)} />
            )}
            {children}
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <div className="float-end d-none d-sm-inline">
          <Link to="/refund-policy">Refund policy</Link>
        </div>
        <strong>
          Copyright &copy; {new Date().getFullYear()} {SITE_NAME}.
        </strong>
      </footer>

      <OnboardingHost workspaceCount={workspaceCount} />
      <ReportsAssistant
        workspaceId={workspaceId}
        workspaceName={workspaceId ? (workspace?.name || null) : null}
        enabled={!isSalesOnly && Boolean(workspaceId) && (demoMode || can('assistant.use'))}
        readOnlyDemo={demoMode}
      />
    </div>
  );
};

const paygNudgeStorageKey = (userId) => {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `payg_nudge_dismissed_${userId || 'anon'}_${ym}`;
};

const usePaygNudge = (billing, userId) => {
  const emailQuota = resolveEmailQuota(billing);
  const emailsUsed = emailQuota.used ?? 0;
  const emailsLimit = emailQuota.limit;
  const emailPct = emailsLimit > 0 ? emailsUsed / emailsLimit : 0;
  const isActive = isPaidSubscription(billing.subscription_status);
  const isPaidPlan = isActive && (billing.plan?.price_cents ?? 0) > 0;
  const paygOff = !billing.payg?.payg_enabled;
  const eligibleForNudge = isPaidPlan && paygOff && emailsLimit > 0 && emailPct >= 0.8;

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

  return { showPaygNudge: eligibleForNudge && !nudgeDismissed, dismissNudge };
};

const PaygNudge = ({ billing, userId }) => {
  const { showPaygNudge, dismissNudge } = usePaygNudge(billing, userId);
  if (!showPaygNudge) return null;
  return (
    <div className="container-fluid">
      <Callout theme="warning" title="Email quota">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <span>You&apos;ve used 80%+ of your included emails. Enable Pay-As-You-Go to keep sending past your quota.</span>
          <div className="d-flex align-items-center gap-2">
            <Link to="/usage#payg" className="btn btn-warning btn-sm">Enable PAYG</Link>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={dismissNudge} aria-label="Dismiss">
              ×
            </button>
          </div>
        </div>
      </Callout>
    </div>
  );
};

const PlanStrip = ({ billing, onManage }) => {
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
  const emailLabel = emailQuota.period === 'billing_period' ? 'Emails' : 'Emails / mo';

  return (
    <div className="plan-strip">
      <div className="plan-strip__row">
        <span className={`badge ${isActive ? 'text-bg-success' : 'plan-strip__badge'}`}>
          <i className="bi bi-credit-card me-1" />
          {planName}{isActive ? '' : ' · trial'}
        </span>
        {credit > 0 && (
          <button type="button" className="badge text-bg-primary border-0" onClick={onManage}>
            <i className="bi bi-wallet2 me-1" />
            {symbolFor(currency)}{credit.toFixed(2)}
          </button>
        )}
        <div className="plan-strip__metrics">
          <Metric label="Workspaces" used={u.workspaces.used} limit={u.workspaces.limit} />
          <Metric label="Contacts" used={u.contacts.used} limit={u.contacts.limit} />
          <Metric label={emailLabel} used={emailsUsed} limit={emailsLimit} />
        </div>
        <button type="button" className="btn btn-outline-secondary btn-sm plan-strip__link" onClick={onManage}>
          Plan & usage <i className="bi bi-chevron-right" />
        </button>
      </div>
    </div>
  );
};

const symbolFor = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const Metric = ({ label, used, limit }) => {
  const cap = limit ?? null;
  const unlimited = cap === null;
  const pct = unlimited ? 12 : Math.min(100, Math.round((used / cap) * 100));
  const danger = !unlimited && used >= cap;
  const warn = !unlimited && pct >= 80 && !danger;
  const theme = danger ? 'danger' : warn ? 'warning' : unlimited ? 'success' : 'primary';
  return (
    <div className="plan-strip__metric">
      <div className="d-flex justify-content-between small mb-1">
        <span className="plan-strip__metric-label">{label}</span>
        <span className={danger ? 'text-danger' : ''} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {used.toLocaleString()}/{unlimited ? '∞' : cap.toLocaleString()}
        </span>
      </div>
      <Progress value={pct} theme={theme} height={6} />
    </div>
  );
};

export default Layout;
