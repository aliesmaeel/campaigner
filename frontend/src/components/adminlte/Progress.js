import React from 'react';

export default function Progress({
  value = 0,
  theme = 'primary',
  striped,
  animated,
  height,
  showLabel,
}) {
  return (
    <div className="progress" style={height ? { height } : undefined}>
      <div
        className={`progress-bar bg-${theme}${striped ? ' progress-bar-striped' : ''}${animated ? ' progress-bar-animated' : ''}`}
        role="progressbar"
        style={{ width: `${value}%` }}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {showLabel ? `${value}%` : null}
      </div>
    </div>
  );
}
