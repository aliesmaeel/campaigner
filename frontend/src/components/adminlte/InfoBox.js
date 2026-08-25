import React from 'react';
import { Link } from 'react-router-dom';

export default function InfoBox({
  title,
  text,
  icon,
  theme = 'info',
  progress,
  progressText,
  url,
  urlText = 'More info',
}) {
  return (
    <div className="info-box">
      {icon && (
        <span className={`info-box-icon text-bg-${theme}`}>
          {typeof icon === 'string' ? <i className={`bi ${icon}`} aria-hidden /> : icon}
        </span>
      )}
      <div className="info-box-content">
        {text && <span className="info-box-text">{text}</span>}
        {title && <span className="info-box-number">{title}</span>}
        {progress !== undefined && progress !== null && (
          <>
            <div className="progress">
              <div className={`progress-bar bg-${theme}`} style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
            </div>
            {progressText && <span className="progress-description">{progressText}</span>}
          </>
        )}
        {url && (
          url.startsWith('/') ? (
            <Link to={url} className="info-box-more">
              {urlText} <i className="bi bi-link-45deg" />
            </Link>
          ) : (
            <a href={url} className="info-box-more">
              {urlText} <i className="bi bi-link-45deg" />
            </a>
          )
        )}
      </div>
    </div>
  );
}
