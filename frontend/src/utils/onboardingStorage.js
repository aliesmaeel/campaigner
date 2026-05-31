const KEY = 'campaigner_onboarding';

export function getOnboardingState() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function isTourComplete(tourId) {
  return Boolean(getOnboardingState()[tourId]);
}

export function completeTour(tourId) {
  const state = getOnboardingState();
  state[tourId] = true;
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function resetTour(tourId) {
  const state = getOnboardingState();
  delete state[tourId];
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function resetAllTours() {
  localStorage.removeItem(KEY);
}
