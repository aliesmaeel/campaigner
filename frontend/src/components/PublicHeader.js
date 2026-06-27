import React from 'react';
import { Link } from 'react-router-dom';
import { SITE_NAME } from '../constants/site';
import BrandLogo from './BrandLogo';

/** Same marketing nav on every public page. Section links use /#id so they work off the homepage. */
export const PUBLIC_NAV_ITEMS = [
  { label: 'Who we are', hash: 'who-we-are' },
  { label: 'Features', hash: 'features' },
  { label: 'Forms', hash: 'forms' },
  { label: 'Newsletters', hash: 'newsletters' },
  { label: 'Designs', hash: 'designs' },
  { label: 'Pricing', hash: 'pricing' },
  { label: 'About', to: '/about' },
  { label: 'Live demo', to: '/demo' },
];

export function PublicNavLinks({ style = S.navLink }) {
  return (
    <>
      {PUBLIC_NAV_ITEMS.map((item) =>
        item.to ? (
          <Link key={item.to} to={item.to} style={style}>
            {item.label}
          </Link>
        ) : (
          <Link key={item.hash} to={`/#${item.hash}`} style={style}>
            {item.label}
          </Link>
        )
      )}
    </>
  );
}

/**
 * Marketing-site header with shared nav + Log in / Sign up (or Open app when authenticated).
 * @param {boolean} [minimal] — auth pages: hide log in / sign up (nav links still shown)
 */
export default function PublicHeader({ minimal = false }) {
  const token = localStorage.getItem('token');

  return (
    <header style={S.nav}>
      <Link to="/" style={S.logo}>
        <BrandLogo size={28} />
        {SITE_NAME}
      </Link>
      <nav style={S.navLinks}>
        <PublicNavLinks />
        {!minimal && (
          token ? (
            <Link to="/workspaces" style={S.btnPrimary}>Open app</Link>
          ) : (
            <>
              <Link to="/login" style={S.navLink}>Log in</Link>
              <Link to="/signup" style={S.btnPrimary}>Sign up</Link>
            </>
          )
        )}
      </nav>
    </header>
  );
}

const S = {
  nav: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '22px 56px',
    position: 'sticky',
    top: 0,
    backdropFilter: 'blur(12px)',
    background: 'rgba(255,255,255,0.7)',
    zIndex: 30,
    borderBottom: '1px solid rgba(15,23,42,0.06)',
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    fontFamily: 'Poppins, sans-serif',
    fontWeight: 700,
    fontSize: 22,
    color: '#2563EB',
    letterSpacing: -0.5,
  },
  navLinks: { display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' },
  navLink: { color: '#475569', fontSize: 14, fontWeight: 500 },
  btnPrimary: {
    background: '#2563EB',
    color: '#fff',
    padding: '10px 18px',
    borderRadius: 10,
    fontWeight: 600,
    fontSize: 14,
    boxShadow: '0 6px 20px rgba(37,99,235,0.25)',
  },
};

/** @deprecated use PublicNavLinks — kept for any stray imports */
export const publicNavLink = S.navLink;
