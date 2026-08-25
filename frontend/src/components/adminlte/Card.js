import React from 'react';

export default function Card({
  title,
  theme,
  outline,
  bodyClass = '',
  headerClass = '',
  footerClass = '',
  tools,
  footer,
  children,
  className = '',
}) {
  let cardClass = 'card';
  if (theme) {
    cardClass = outline ? `card card-outline card-${theme}` : `card card-${theme}`;
  }
  return (
    <div className={`${cardClass} ${className}`.trim()}>
      {(title || tools) && (
        <div className={`card-header ${headerClass}`.trim()}>
          {title ? <h3 className="card-title">{title}</h3> : null}
          {tools && <div className="card-tools">{tools}</div>}
        </div>
      )}
      <div className={`card-body ${bodyClass}`.trim()}>{children}</div>
      {footer && <div className={`card-footer ${footerClass}`.trim()}>{footer}</div>}
    </div>
  );
}
