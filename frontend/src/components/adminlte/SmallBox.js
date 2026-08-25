import React from 'react';
import { Link } from 'react-router-dom';

const DARK_LINK_THEMES = ['warning', 'light'];

export default function SmallBox({
  title,
  text,
  icon,
  theme = 'primary',
  url,
  urlText = 'More info',
}) {
  const linkColor = DARK_LINK_THEMES.includes(theme) ? 'link-dark' : 'link-light';
  const footerClass = `small-box-footer ${linkColor} link-underline-opacity-0 link-underline-opacity-50-hover`;
  return (
    <div className={`small-box text-bg-${theme}`}>
      <div className="inner">
        <h3>{title}</h3>
        {text && <p>{text}</p>}
      </div>
      {icon && (
        typeof icon === 'string'
          ? <i className={`small-box-icon bi ${icon}`} aria-hidden />
          : <span className="small-box-icon" aria-hidden>{icon}</span>
      )}
      {url && (
        url.startsWith('/') ? (
          <Link to={url} className={footerClass}>
            {urlText} <i className="bi bi-link-45deg" />
          </Link>
        ) : (
          <a href={url} className={footerClass}>
            {urlText} <i className="bi bi-link-45deg" />
          </a>
        )
      )}
    </div>
  );
}
