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

  if (pathname.includes('/contacts')) {
    return ONBOARDING_TOURS.contacts;
  }

  if (pathname.includes('/campaigns') && !pathname.includes('/edit')) {
    return ONBOARDING_TOURS.campaigns;
  }

  if (pathname.includes('/templates')) {
    return ONBOARDING_TOURS.templates;
  }

  return null;
}

/**
 * Auto-start page tips. Checklist (FirstSendChecklist) is the primary setup path —
 * tours stay secondary and follow setup order without forcing the sidebar tour
 * ahead of the contacts tour.
 */
function resolveAutoTour(pathname, workspaceCount) {
  const tour = resolveTourForPage(pathname, workspaceCount);
  if (!tour) return null;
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
    // Give the first-send checklist a moment to paint before tip balloons.
    const t = window.setTimeout(() => setActiveTour(tourConfig), 1200);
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

/** Tips button: always the page-relevant tour (setup checklist is primary). */
export function resolveTourForHelp(pathname, workspaceCount = 0) {
  return resolveTourForPage(pathname, workspaceCount);
}

export { ONBOARDING_TOURS, getTourForPath };
