import React from 'react';

export default function Callout({ theme = 'info', title, icon, children }) {
  return (
    <div className={`callout callout-${theme}`}>
      {icon && <i className={`bi ${icon} me-2`} />}
      {title && <h5 className="mb-1">{title}</h5>}
      {children}
    </div>
  );
}
