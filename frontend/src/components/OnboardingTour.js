import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { completeTour } from '../utils/onboardingStorage';
import { filterAvailableSteps } from '../constants/onboardingTours';

const BALLOON_EST_HEIGHT = 200;
const BALLOON_MAX_W = 320;

/**
 * Step-by-step learning balloons anchored to [data-tour="…"] elements.
 */
export default function OnboardingTour({ tour, onClose, forceOpen = false }) {
  const [open, setOpen] = useState(forceOpen);
  const [index, setIndex] = useState(0);
  const [steps, setSteps] = useState([]);
  const [anchor, setAnchor] = useState(null);
  const [placement, setPlacement] = useState('bottom');
  const scrolledStepRef = useRef(null);

  useEffect(() => {
    if (!tour) return;
    const timer = window.setTimeout(() => {
      const available = filterAvailableSteps(tour.steps);
      setSteps(available);
      setIndex(0);
      scrolledStepRef.current = null;
      if (available.length > 0) setOpen(true);
      else onClose?.();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [tour, onClose]);

  const step = steps[index];

  const updateAnchor = useCallback(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) {
      setAnchor(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setAnchor({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
    document.querySelectorAll('[data-tour].onboarding-target').forEach((n) => n.classList.remove('onboarding-target'));
    el.classList.add('onboarding-target');
    setPlacement(pickPlacement(r, step.placement || 'bottom'));
  }, [step]);

  const focusTarget = useCallback(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) return;
    const stepKey = `${step.target}-${index}`;
    if (scrolledStepRef.current === stepKey) return;
    scrolledStepRef.current = stepKey;
    const scrollRoot = document.querySelector('.page-body');
    if (scrollRoot) {
      const elRect = el.getBoundingClientRect();
      const rootRect = scrollRoot.getBoundingClientRect();
      const offset = elRect.top - rootRect.top + scrollRoot.scrollTop - 24;
      scrollRoot.scrollTo({ top: Math.max(0, offset), behavior: 'auto' });
    } else {
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  }, [step, index]);

  useEffect(() => {
    if (!open || !step) return;
    focusTarget();
    const t = window.setTimeout(updateAnchor, 50);
    return () => window.clearTimeout(t);
  }, [open, step, index, focusTarget, updateAnchor]);

  useEffect(() => {
    if (!open || !step) return;
    const scrollRoot = document.querySelector('.page-body');
    let raf = 0;
    const onScrollOrResize = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(updateAnchor);
    };
    window.addEventListener('resize', onScrollOrResize);
    scrollRoot?.addEventListener('scroll', onScrollOrResize, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', onScrollOrResize);
      scrollRoot?.removeEventListener('scroll', onScrollOrResize);
    };
  }, [open, step, updateAnchor]);

  const cleanup = () => {
    document.querySelectorAll('[data-tour].onboarding-target').forEach((n) => n.classList.remove('onboarding-target'));
    document.body.classList.remove('onboarding-active');
  };

  const finish = () => {
    cleanup();
    if (tour?.id && !String(tour.id).endsWith('-help')) {
      completeTour(tour.id);
    }
    setOpen(false);
    onClose?.();
  };

  useEffect(() => {
    if (!open) return undefined;
    document.body.classList.add('onboarding-active');
    return () => {
      document.body.classList.remove('onboarding-active');
    };
  }, [open]);

  const skip = () => finish();

  const next = () => {
    if (index < steps.length - 1) {
      scrolledStepRef.current = null;
      setIndex((i) => i + 1);
    } else finish();
  };

  if (!open || !step || !anchor) return null;

  const balloonStyle = getBalloonPosition(anchor, placement);

  return createPortal(
    <div className="onboarding-layer" role="presentation">
      <div
        className="onboarding-spotlight"
        style={{
          top: anchor.top - 6,
          left: anchor.left - 6,
          width: anchor.width + 12,
          height: anchor.height + 12,
        }}
      />
      <div
        className="onboarding-balloon"
        style={balloonStyle}
        role="dialog"
        aria-labelledby="onboarding-title"
        aria-describedby="onboarding-body"
      >
        <div className="onboarding-balloon__header">
          <span className="onboarding-balloon__step">
            {index + 1} of {steps.length}
          </span>
          <button type="button" className="onboarding-balloon__close" onClick={skip} aria-label="Close tips">
            ×
          </button>
        </div>
        <h3 id="onboarding-title" className="onboarding-balloon__title">{step.title}</h3>
        <p id="onboarding-body" className="onboarding-balloon__body">{step.body}</p>
        <div className="onboarding-balloon__actions">
          <button type="button" className="onboarding-balloon__skip" onClick={skip}>
            Skip tour
          </button>
          <button type="button" className="onboarding-balloon__next" onClick={next}>
            {index < steps.length - 1 ? 'Next' : 'Got it'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Prefer top placement when balloon would sit below the viewport (long pages). */
function pickPlacement(anchorRect, preferred) {
  const spaceBelow = window.innerHeight - (anchorRect.top + anchorRect.height);
  const spaceAbove = anchorRect.top;
  if (preferred === 'bottom' && spaceBelow < BALLOON_EST_HEIGHT + 24 && spaceAbove > spaceBelow) {
    return 'top';
  }
  if (preferred === 'top' && spaceAbove < BALLOON_EST_HEIGHT + 24 && spaceBelow > spaceAbove) {
    return 'bottom';
  }
  return preferred;
}

function getBalloonPosition(anchor, placement) {
  const gap = 12;
  const pad = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.min(Math.max(pad, anchor.left), vw - BALLOON_MAX_W - pad);

  const base = { position: 'fixed', maxWidth: BALLOON_MAX_W, zIndex: 10001, left };

  if (placement === 'top') {
    const bottom = vh - anchor.top + gap;
    return { ...base, bottom: Math.max(pad, bottom), top: 'auto' };
  }

  if (placement === 'right') {
    const top = Math.min(Math.max(pad, anchor.top), vh - BALLOON_EST_HEIGHT - pad);
    const maxLeft = vw - BALLOON_MAX_W - pad;
    const proposedLeft = anchor.left + anchor.width + gap;
    if (proposedLeft > maxLeft) {
      return getBalloonPosition(anchor, 'bottom');
    }
    return { ...base, top, left: proposedLeft };
  }

  if (placement === 'left') {
    const top = Math.min(Math.max(pad, anchor.top), vh - BALLOON_EST_HEIGHT - pad);
    return { ...base, top, right: vw - anchor.left + gap, left: 'auto' };
  }

  // bottom (default) — clamp so balloon stays in viewport
  let top = anchor.top + anchor.height + gap;
  top = Math.min(top, vh - BALLOON_EST_HEIGHT - pad);
  top = Math.max(pad, top);
  return { ...base, top };
}

/** Button to re-open tips for the current page tour */
export function OnboardingHelpButton({ tour, label = 'Tips' }) {
  const [show, setShow] = useState(false);
  if (!tour?.steps?.length) return null;

  const helpTour = show ? { ...tour, id: `${tour.id}-help` } : null;

  return (
    <>
      <button
        type="button"
        className="onboarding-help-btn"
        onClick={() => setShow(true)}
        title="Show page tips"
      >
        {label}
      </button>
      {helpTour && (
        <OnboardingTour tour={helpTour} forceOpen onClose={() => setShow(false)} />
      )}
    </>
  );
}
