export const NAV_TOUR = {
  Contacts: 'nav-contacts',
  'Email setup': 'nav-email-setup',
  Templates: 'nav-templates',
  Campaigns: 'nav-campaigns',
};

export function navPathMatches(location, targetPath) {
  const [pathPart, queryPart = ''] = targetPath.split('?');
  if (location.pathname !== pathPart && !location.pathname.startsWith(`${pathPart}/`)) {
    return false;
  }
  if (location.pathname !== pathPart) {
    return !queryPart;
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
}

export function isSendPath(path) {
  return path.includes('/campaigns') || path.includes('/newsletters') || path.includes('/test-emails');
}

export function isSettingsPath(path) {
  return path.startsWith('/email-setup') || path.includes('/integrations');
}

export function isNavItemActive(item, location, wsId) {
  if (item.label === 'Reports') {
    return location.pathname.startsWith(`/workspaces/${wsId}/reports`);
  }
  return location.pathname === item.path
    || (item.path !== '/workspaces' && item.path && location.pathname.startsWith(item.path));
}

export function buildDashboardNav({
  demoMode,
  isSalesOnly,
  wsId,
  sentCampaignId,
  can,
  canAny,
  user,
}) {
  const integrationsBase = wsId ? `/workspaces/${wsId}/integrations` : null;
  const settingsChildren = [
    ...(demoMode || canAny('sending.read', 'sending.write') ? [
      { icon: 'bi-at', label: 'Email setup', path: '/email-setup' },
    ] : []),
    ...(integrationsBase && (demoMode || canAny('integrations.read', 'integrations.write', 'integrations.delete')) ? [
      { icon: 'bi-plug', label: 'Integrations', path: integrationsBase },
      { icon: 'bi-diagram-3', label: 'Automations', path: `${integrationsBase}?section=automate` },
      { icon: 'bi-shield-check', label: 'Privacy', path: `${integrationsBase}?section=privacy` },
    ] : []),
  ];

  const sendChildren = wsId ? [
    ...(demoMode || canAny('campaigns.read', 'campaigns.write', 'campaigns.delete', 'campaigns.send') ? [
      { icon: 'bi-envelope', label: 'Campaigns', path: `/workspaces/${wsId}/campaigns`, tourKey: NAV_TOUR.Campaigns },
    ] : []),
    ...(demoMode || canAny('newsletters.read', 'newsletters.write', 'newsletters.delete', 'newsletters.send') ? [
      { icon: 'bi-newspaper', label: 'Newsletters', path: `/workspaces/${wsId}/newsletters` },
    ] : []),
    ...(demoMode || canAny('test_emails.read', 'test_emails.write', 'test_emails.delete', 'test_emails.send') ? [
      { icon: 'bi-eyedropper', label: 'Send test email', path: `/workspaces/${wsId}/test-emails` },
    ] : []),
  ] : [];

  if (demoMode) {
    return [
      ...(wsId ? [
        { icon: 'bi-person-lines-fill', label: 'Contacts', path: `/workspaces/${wsId}/contacts`, tourKey: NAV_TOUR.Contacts },
        { icon: 'bi-tag', label: 'Tags', path: `/workspaces/${wsId}/tags` },
        { icon: 'bi-funnel', label: 'Segments', path: `/workspaces/${wsId}/segments` },
        {
          icon: 'bi-send',
          label: 'Send',
          path: `/workspaces/${wsId}/campaigns`,
          tourKey: NAV_TOUR.Campaigns,
          group: 'send',
          children: sendChildren,
        },
        { icon: 'bi-graph-up', label: 'Reports', path: `/workspaces/${wsId}/reports${sentCampaignId ? `/${sentCampaignId}` : ''}` },
        { icon: 'bi-palette', label: 'Templates', path: `/workspaces/${wsId}/templates`, tourKey: NAV_TOUR.Templates },
        { icon: 'bi-globe', label: 'Pages', path: `/workspaces/${wsId}/pages` },
        { icon: 'bi-people', label: 'Members', path: `/workspaces/${wsId}/members` },
      ] : []),
      { icon: 'bi-bar-chart', label: 'Plan & usage', path: '/usage' },
      ...(settingsChildren.length > 0 ? [{
        icon: 'bi-gear',
        label: 'Settings',
        path: settingsChildren[0].path,
        tourKey: NAV_TOUR['Email setup'],
        group: 'settings',
        children: settingsChildren,
      }] : []),
    ];
  }

  if (isSalesOnly) {
    return [{ icon: 'bi-handshake', label: 'Sales', path: '/sales' }];
  }

  return [
    { icon: 'bi-building', label: 'Workspaces', path: '/workspaces' },
    ...(wsId ? [
      ...(can('contacts.read') ? [
        { icon: 'bi-person-lines-fill', label: 'Contacts', path: `/workspaces/${wsId}/contacts`, tourKey: NAV_TOUR.Contacts },
      ] : []),
      ...(can('tags.read') ? [
        { icon: 'bi-tag', label: 'Tags', path: `/workspaces/${wsId}/tags` },
      ] : []),
      ...(can('segments.read') ? [
        { icon: 'bi-funnel', label: 'Segments', path: `/workspaces/${wsId}/segments` },
      ] : []),
      ...(sendChildren.length > 0 ? [{
        icon: 'bi-send',
        label: 'Send',
        path: `/workspaces/${wsId}/campaigns`,
        tourKey: NAV_TOUR.Campaigns,
        group: 'send',
        children: sendChildren,
      }] : []),
      ...(can('reports.read') ? [
        { icon: 'bi-graph-up', label: 'Reports', path: `/workspaces/${wsId}/reports` },
      ] : []),
      ...(can('templates.read') ? [
        { icon: 'bi-palette', label: 'Templates', path: `/workspaces/${wsId}/templates`, tourKey: NAV_TOUR.Templates },
      ] : []),
      ...(canAny('pages.read', 'pages.write', 'pages.delete') ? [
        { icon: 'bi-globe', label: 'Pages', path: `/workspaces/${wsId}/pages` },
      ] : []),
      ...(can('members.read') ? [
        { icon: 'bi-people', label: 'Members', path: `/workspaces/${wsId}/members` },
      ] : []),
    ] : []),
    ...(canAny('usage.read', 'billing.read') ? [
      { icon: 'bi-bar-chart', label: 'Plan & usage', path: '/usage' },
    ] : []),
    ...(can('billing.read') ? [{
      icon: 'bi-credit-card',
      label: 'Billing',
      path: '/billing/plans',
      group: 'billing',
      children: [
        { icon: 'bi-credit-card', label: 'Plans', path: '/billing/plans' },
        { icon: 'bi-receipt', label: 'Invoices', path: '/billing/history' },
        { icon: 'bi-wallet2', label: 'Manage subscription', path: '/billing/subscription' },
      ],
    }] : []),
    ...(user?.is_sales ? [
      { icon: 'bi-handshake', label: 'Sales', path: '/sales' },
    ] : []),
    ...(settingsChildren.length > 0 ? [{
      icon: 'bi-gear',
      label: 'Settings',
      path: settingsChildren[0].path,
      tourKey: NAV_TOUR['Email setup'],
      group: 'settings',
      children: settingsChildren,
    }] : []),
    ...(user?.is_super_admin ? [{
      icon: 'bi-shield-lock',
      label: 'Admin',
      path: '/admin/operations',
      group: 'admin',
      children: [
        { icon: 'bi-hdd-network', label: 'Operations', path: '/admin/operations' },
        { icon: 'bi-heart-pulse', label: 'Monitoring', path: '/admin/monitoring' },
        { icon: 'bi-envelope', label: 'Contact', path: '/admin/contacts/contact' },
        { icon: 'bi-file-earmark-text', label: 'Proposal', path: '/admin/contacts/proposal' },
        { icon: 'bi-search', label: 'SEO', path: '/admin/marketing/seo' },
        { icon: 'bi-handshake', label: 'Sales', path: '/admin/sales' },
        { icon: 'bi-cash-stack', label: 'Billing & Finance', path: '/admin/billing' },
      ],
    }] : []),
  ];
}
