/** @typedef {{ target: string, title: string, body: string, placement?: 'top'|'bottom'|'left'|'right' }} OnboardingStep */

/** @type {Record<string, { id: string, steps: OnboardingStep[] }>} */
export const ONBOARDING_TOURS = {
  workspaces: {
    id: 'workspaces',
    steps: [
      {
        target: 'workspace-new',
        title: 'Create a workspace',
        body: 'A workspace is your brand’s home — contacts, campaigns, and templates all live here. Start by creating one.',
        placement: 'bottom',
      },
      {
        target: 'workspace-card',
        title: 'Open your workspace',
        body: 'Click a workspace card to open it. You’ll land on Contacts to add your audience.',
        placement: 'top',
      },
    ],
  },
  sidebar: {
    id: 'sidebar',
    steps: [
      {
        target: 'nav-email-setup',
        title: 'Email setup',
        body: 'Verify your sending domain once for your account. All workspaces use the same setup — do this before your first send.',
        placement: 'right',
      },
      {
        target: 'nav-contacts',
        title: 'Contacts',
        body: 'Import subscribers or add people manually. Only add contacts who agreed to receive your emails.',
        placement: 'right',
      },
      {
        target: 'nav-campaigns',
        title: 'Campaigns',
        body: 'Create a campaign, design the message, pick who receives it, then send or schedule.',
        placement: 'right',
      },
      {
        target: 'nav-templates',
        title: 'Templates',
        body: 'Save reusable email designs so every campaign starts from a polished layout.',
        placement: 'right',
      },
    ],
  },
  contacts: {
    id: 'contacts',
    steps: [
      {
        target: 'contacts-import',
        title: 'Import your list',
        body: 'Upload a CSV or Excel file. Map columns to email, name, and tags — imports run in the background.',
        placement: 'bottom',
      },
      {
        target: 'contacts-add',
        title: 'Add one contact',
        body: 'Use this for a single signup or test address. You can tag contacts for segments later.',
        placement: 'bottom',
      },
    ],
  },
  campaigns: {
    id: 'campaigns',
    steps: [
      {
        target: 'campaigns-new',
        title: 'Your first campaign',
        body: 'Give it a name and subject line, then open the editor to design your email and choose recipients.',
        placement: 'bottom',
      },
    ],
  },
  templates: {
    id: 'templates',
    steps: [
      {
        target: 'templates-new',
        title: 'Email templates',
        body: 'Build a template once and reuse it when creating campaigns — great for newsletters and promos.',
        placement: 'bottom',
      },
    ],
  },
};

/** Pick tour for current app route (contacts sequencing handled in OnboardingHost). */
export function getTourForPath(pathname) {
  if (pathname === '/email-setup') {
    return {
      id: 'email-setup',
      steps: [
        {
          target: 'email-setup-form',
          title: 'Verify your sender',
          body: 'Add and verify your domain once. Every workspace on your account will use it for sending.',
          placement: 'top',
        },
      ],
    };
  }

  const wsMatch = pathname.match(/^\/workspaces\/[^/]+\/(campaigns|templates)/);
  if (!wsMatch) return null;
  return ONBOARDING_TOURS[wsMatch[1]] || null;
}

/** Filter steps to targets that exist in the DOM. */
export function filterAvailableSteps(steps) {
  return steps.filter((s) => document.querySelector(`[data-tour="${s.target}"]`));
}
