import React, { useState } from 'react';

export default function Alert({
  theme = 'info',
  title,
  icon,
  dismissable,
  children,
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className={`alert alert-${theme}${dismissable ? ' alert-dismissible' : ''}`} role="alert">
      {icon && <i className={`bi ${icon} me-2`} />}
      {title && <strong className="me-1">{title}</strong>}
      {children}
      {dismissable && (
        <button
          type="button"
          className="btn-close"
          aria-label="Close"
          onClick={() => setOpen(false)}
        />
      )}
    </div>
  );
}
