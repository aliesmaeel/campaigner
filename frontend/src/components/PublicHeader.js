import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaBars, FaTimes, FaSun, FaMoon } from 'react-icons/fa';
import { SITE_NAME } from '../constants/site';
import { useTheme } from '../hooks/useTheme';
import BrandLogo from './BrandLogo';
import PublicAssistant from './PublicAssistant';

/** Same marketing nav on every public page. Section links use /#id so they work off the homepage. */
export const PUBLIC_NAV_ITEMS = [
  { label: 'Who we are', hash: 'who-we-are' },
  { label: 'Features', hash: 'features' },
  { label: 'Forms', hash: 'forms' },
  { label: 'Pages', hash: 'landing-pages' },
  { label: 'Newsletters', hash: 'newsletters' },
  { label: 'Designs', hash: 'designs' },
  { label: 'Pricing', hash: 'pricing' },
  { label: 'About', to: '/about' },
  { label: 'Live demo', to: '/demo' },
];

export function PublicNavLinks({ style = S.navLink, onNavigate }) {
  return (
    <>
      {PUBLIC_NAV_ITEMS.map((item) =>
        item.to ? (
          <Link key={item.to} to={item.to} style={style} onClick={onNavigate}>
            {item.label}
          </Link>
        ) : (
          <Link key={item.hash} to={`/#${item.hash}`} style={style} onClick={onNavigate}>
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
  const [menuOpen, setMenuOpen] = useState(false);
  const { isDark, toggleTheme } = useTheme();

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setMenuOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className={`public-header${menuOpen ? ' public-header--open' : ''}`} style={S.nav}>
      <style>{headerCss}</style>

      <div className="public-header__bar" style={S.bar}>
        <Link to="/" className="public-header__logo" style={S.logo} onClick={closeMenu}>
          <BrandLogo size={46} />
          {SITE_NAME}
        </Link>

        <nav className="public-header__desktop" aria-label="Primary">
          <PublicNavLinks />
          <button
            type="button"
            className="public-theme-toggle public-theme-toggle--labeled"
            onClick={toggleTheme}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <FaSun size={16} /> : <FaMoon size={16} />}
            <span className="public-theme-toggle__label">{isDark ? 'Light' : 'Dark'}</span>
          </button>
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

        <div className="public-header__mobile-actions">
          <button
            type="button"
            className="public-theme-toggle"
            onClick={toggleTheme}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <FaSun size={16} /> : <FaMoon size={16} />}
          </button>
          <button
            type="button"
            className="public-header__toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="public-header-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          >
            {menuOpen ? <FaTimes size={20} /> : <FaBars size={20} />}
          </button>
        </div>
      </div>

      <nav
        id="public-header-menu"
        className="public-header__mobile"
        aria-label="Mobile"
        hidden={!menuOpen}
      >
        <PublicNavLinks style={S.mobileLink} onNavigate={closeMenu} />
        {!minimal && (
          <div style={S.mobileAuth}>
            {token ? (
              <Link to="/workspaces" style={{ ...S.btnPrimary, ...S.mobileCta }} onClick={closeMenu}>
                Open app
              </Link>
            ) : (
              <>
                <Link to="/login" style={S.mobileLink} onClick={closeMenu}>Log in</Link>
                <Link to="/signup" style={{ ...S.btnPrimary, ...S.mobileCta }} onClick={closeMenu}>
                  Sign up
                </Link>
              </>
            )}
          </div>
        )}
      </nav>

      <PublicAssistant />
    </header>
  );
}

const S = {
  nav: {
    position: 'sticky',
    top: 0,
    backdropFilter: 'blur(12px)',
    background: 'var(--pub-header-bg)',
    zIndex: 30,
    borderBottom: '1px solid var(--pub-border)',
  },
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    minHeight: 40,
  },
  logo: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 10,
    fontFamily: 'Poppins, sans-serif',
    fontWeight: 700,
    color: '#2563EB',
    letterSpacing: -0.5,
    flexShrink: 0,
    textDecoration: 'none',
    lineHeight: 1,
  },
  navLink: {
    color: 'var(--pub-text-muted)',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
    whiteSpace: 'nowrap',
  },
  btnPrimary: {
    background: '#2563EB',
    color: '#fff',
    padding: '10px 18px',
    borderRadius: 10,
    fontWeight: 600,
    fontSize: 14,
    boxShadow: '0 6px 20px rgba(37,99,235,0.25)',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
  },
  mobileLink: {
    color: 'var(--pub-text-secondary)',
    fontSize: 16,
    fontWeight: 500,
    textDecoration: 'none',
    padding: '12px 4px',
    borderBottom: '1px solid var(--pub-border-light)',
  },
  mobileAuth: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    marginTop: 12,
  },
  mobileCta: {
    textAlign: 'center',
    display: 'block',
  },
};

const headerCss = `
  .public-header__bar {
    padding: 16px 20px;
  }
  .public-header__logo {
    font-size: 20px;
  }
  .public-header__logo img {
    background: transparent;
    object-fit: contain;
  }
  .public-header__desktop {
    display: none;
    align-items: center;
    gap: 20px;
    flex-wrap: nowrap;
  }
  .public-theme-toggle__label {
    display: none;
  }
  .public-header__mobile-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .public-header__toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border: 1px solid var(--pub-border-strong);
    border-radius: 10px;
    background: var(--pub-toggle-bg);
    color: var(--pub-toggle-color);
    cursor: pointer;
    flex-shrink: 0;
    padding: 0;
    line-height: 0;
    margin: 0;
    appearance: none;
    -webkit-appearance: none;
  }
  .public-header__mobile {
    display: none;
    flex-direction: column;
    gap: 4px;
    padding: 8px 20px 20px;
    border-top: 1px solid var(--pub-border);
    max-height: calc(100vh - 72px);
    overflow-y: auto;
  }
  .public-header--open .public-header__mobile {
    display: flex;
  }

  @media (min-width: 901px) {
    .public-header__bar {
      padding: 22px 56px;
    }
    .public-header__logo {
      font-size: 22px;
    }
    .public-header__desktop {
      display: flex;
    }
    .public-theme-toggle__label {
      display: inline;
    }
    .public-header__mobile-actions {
      display: none;
    }
    .public-header__mobile,
    .public-header--open .public-header__mobile {
      display: none;
    }
  }
`;

/** @deprecated use PublicNavLinks — kept for any stray imports */
export const publicNavLink = S.navLink;
