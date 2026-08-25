import { useEffect, useState } from 'react';

/** Observe an element once; `inView` stays true after the first intersection. */
export function useInView({ threshold = 0.2, rootMargin = '0px' } = {}) {
  const [node, setNode] = useState(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!node || inView) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          obs.disconnect();
        }
      },
      { threshold, rootMargin }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [node, inView, threshold, rootMargin]);

  return { ref: setNode, inView };
}
