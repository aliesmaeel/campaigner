import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import OnboardingTour from './OnboardingTour';
import { getTourForPath, ONBOARDING_TOURS } from '../constants/onboardingTours';
import { isTourComplete } from '../utils/onboardingStorage';

/** Tour definition for the current page (for auto-start and “Tips” button). */
export function resolveTourForPage(pathname, workspaceCount = 0) {
  if (/\/workspaces\/?$/.test(pathname) || pathname === '/workspaces') {
    const base = ONBOARDING_TOURS.workspaces;
    const steps =
      workspaceCount === 0
        ? base.steps.filter((s) => s.target === 'workspace-new')
        : base.steps.filter((s) => s.target === 'workspace-card');
    return { ...base, steps };
  }

  if (pathname.includes('/contacts')) {
    return ONBOARDING_TOURS.contacts;
  }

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

  if (pathname.includes('/campaigns') && !pathname.includes('/edit')) {
    return ONBOARDING_TOURS.campaigns;
  }

  if (pathname.includes('/templates')) {
    return ONBOARDING_TOURS.templates;
  }

  return null;
}

/** Which tour to auto-start (respects completion + contacts/sidebar order). */
function resolveAutoTour(pathname, workspaceCount) {
  const tour = resolveTourForPage(pathname, workspaceCount);
  if (!tour) return null;

  if (pathname.includes('/contacts')) {
    if (!isTourComplete('sidebar')) return ONBOARDING_TOURS.sidebar;
    if (!isTourComplete('contacts')) return ONBOARDING_TOURS.contacts;
    return null;
  }

  if (isTourComplete(tour.id)) return null;
  return tour;
}

/**
 * Auto-starts page tours for new users (once per tour, stored in localStorage).
 */
export default function OnboardingHost({ workspaceCount = 0 }) {
  const { pathname } = useLocation();
  const [activeTour, setActiveTour] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  const tourConfig = useMemo(
    () => resolveAutoTour(pathname, workspaceCount),
    [pathname, workspaceCount]
  );

  useEffect(() => {
    setDismissed(false);
    if (!tourConfig) {
      setActiveTour(null);
      return;
    }
    const t = window.setTimeout(() => setActiveTour(tourConfig), 600);
    return () => window.clearTimeout(t);
  }, [tourConfig]);

  if (!activeTour || dismissed) return null;

  return (
    <OnboardingTour
      tour={activeTour}
      onClose={() => setDismissed(true)}
    />
  );
}

/** Tips button: same order as auto-tour on contacts, otherwise current page tour. */
export function resolveTourForHelp(pathname, workspaceCount = 0) {
  if (pathname.includes('/contacts')) {
    if (!isTourComplete('sidebar')) return ONBOARDING_TOURS.sidebar;
    return ONBOARDING_TOURS.contacts;
  }
  return resolveTourForPage(pathname, workspaceCount);
}

export { ONBOARDING_TOURS, getTourForPath };
