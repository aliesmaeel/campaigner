import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

/**
 * The "how this works" animation shown at the top of every setup step.
 *
 * Plays once when the step it belongs to is entered (remount via `playKey`),
 * leaves every node lit, and replays on hover. With reduced motion it renders
 * fully lit and still — the strip reads as a static diagram.
 *
 * @param {{steps: {icon: React.ReactNode, title: string, sub: string}[], playKey: string}} props
 */
export default function FlowStrip({ steps, playKey }) {
  const reduced = usePrefersReducedMotion();
  const [run, setRun] = useState(0);

  // New step → play again from the start.
  useEffect(() => { setRun((r) => r + 1); }, [playKey]);

  const mode = reduced ? 'iflow--static' : 'iflow--play';

  return (
    <div
      key={run}
      className={`iflow iflow--${steps.length} ${mode}`}
      onMouseEnter={() => { if (!reduced) setRun((r) => r + 1); }}
      aria-label={steps.map((s) => s.title).join(' → ')}
    >
      {steps.map((s) => (
        <div className="iflow__node" key={s.title}>
          <span className="iflow__ic" aria-hidden>{s.icon}</span>
          <span className="iflow__lbl"><b>{s.title}</b>{s.sub}</span>
        </div>
      ))}
    </div>
  );
}
