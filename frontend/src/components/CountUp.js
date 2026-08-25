import React, { useEffect, useRef, useState } from 'react';
import { useInView } from '../hooks/useInView';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

/** 0–1 eased progress. Starts when `active` becomes true; stays at 1 after. */
export function useTimedProgress({
  active = false,
  duration = 1100,
  delay = 0,
  reduced = false,
} = {}) {
  const [progress, setProgress] = useState(reduced ? 1 : 0);
  const started = useRef(false);

  useEffect(() => {
    if (reduced) {
      setProgress(1);
      return undefined;
    }
    if (!active || started.current) return undefined;
    started.current = true;
    let raf;
    let startAt = 0;
    const tick = (now) => {
      if (!startAt) startAt = now + delay;
      const elapsed = now - startAt;
      if (elapsed < 0) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const t = Math.min(1, elapsed / duration);
      setProgress(easeOutCubic(t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, duration, delay, reduced]);

  return progress;
}

function formatValue(n, decimals) {
  if (decimals > 0) return n.toFixed(decimals);
  return Math.round(n).toLocaleString();
}

export default function CountUp({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 900,
  inView: inViewProp,
  className,
  style,
  ariaLabel,
}) {
  const reduced = usePrefersReducedMotion();
  const { ref, inView: observed } = useInView();
  const inView = inViewProp ?? observed;
  const [display, setDisplay] = useState(reduced ? value : 0);
  const started = useRef(false);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return undefined;
    }
    if (!inView || started.current) return undefined;
    started.current = true;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      setDisplay(value * easeOutCubic(t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value, duration, reduced]);

  const label = ariaLabel ?? `${prefix}${formatValue(value, decimals)}${suffix}`;

  return (
    <span
      ref={inViewProp === undefined ? ref : undefined}
      className={className}
      style={{ fontVariantNumeric: 'tabular-nums', ...style }}
      aria-label={label}
    >
      {prefix}{formatValue(display, decimals)}{suffix}
    </span>
  );
}
