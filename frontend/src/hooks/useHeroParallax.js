import { useEffect, useRef } from 'react';

/** Subtle translateY on scroll. No-ops when reduced-motion or viewport ≤ 900px. */
export function useHeroParallax(reduced) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return undefined;

    const mq = window.matchMedia('(max-width: 900px)');
    let raf = 0;

    const apply = () => {
      raf = 0;
      if (mq.matches) {
        el.style.transform = '';
        return;
      }
      const y = Math.max(-24, Math.min(24, window.scrollY * 0.06));
      el.style.transform = `translate3d(0, ${y}px, 0)`;
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };

    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    mq.addEventListener('change', apply);
    return () => {
      window.removeEventListener('scroll', onScroll);
      mq.removeEventListener('change', apply);
      if (raf) cancelAnimationFrame(raf);
      el.style.transform = '';
    };
  }, [reduced]);

  return ref;
}
