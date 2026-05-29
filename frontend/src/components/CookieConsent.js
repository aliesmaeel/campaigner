import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SITE_NAME } from '../constants/site';

const STORAGE_KEY = 'cookie_consent';

/** @returns {'all' | 'essential' | null} */
export function getCookieConsent() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'all' || v === 'essential') return v;
  } catch {
    /* ignore */
  }
  return null;
}

export function hasAnalyticsConsent() {
  return getCookieConsent() === 'all';
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    setVisible(getCookieConsent() === null);
  }, []);

  const save = (value) => {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* ignore */
    }
    setVisible(false);
    window.dispatchEvent(new CustomEvent('cookie-consent-changed', { detail: value }));
  };

  if (!visible) return null;

  return (
    <div style={S.banner} role="dialog" aria-labelledby="cookie-consent-title" aria-live="polite">
      <div style={S.inner}>
        <div style={S.text}>
          <p id="cookie-consent-title" style={S.title}>Cookies &amp; similar technologies</p>
          <p style={S.body}>
            We use essential storage so you can log in, remember your preferences, and keep this site secure.
            {showDetails ? (
              <>
                {' '}Optional analytics cookies are not loaded unless you accept them. We do not sell your data.
                See our{' '}
                <Link to="/privacy-policy#cookies" style={S.link} onClick={() => setShowDetails(false)}>
                  Privacy Policy
                </Link>{' '}
                for details. This notice meets UK GDPR and PECR requirements for visitors in the UK and EEA.
              </>
            ) : (
              <>
                {' '}
                <button type="button" style={S.textBtn} onClick={() => setShowDetails(true)}>
                  Learn more
                </button>
              </>
            )}
          </p>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnSecondary} onClick={() => save('essential')}>
            Essential only
          </button>
          <button type="button" style={S.btnPrimary} onClick={() => save('all')}>
            Accept all
          </button>
        </div>
      </div>
      <p style={S.footnote}>
        By continuing to use {SITE_NAME} without choosing, only essential storage applies. You can change your mind anytime via{' '}
        <Link to="/privacy-policy#cookies" style={S.link}>Privacy Policy</Link>.
      </p>
    </div>
  );
}

const S = {
  banner: {
    position: 'fixed',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    padding: '16px 20px 20px',
    background: 'rgba(255,255,255,0.96)',
    backdropFilter: 'blur(14px)',
    borderTop: '1px solid rgba(15,23,42,0.1)',
    boxShadow: '0 -8px 40px rgba(15,23,42,0.12)',
  },
  inner: {
    maxWidth: 1100,
    margin: '0 auto',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
  },
  text: { flex: '1 1 320px', minWidth: 0 },
  title: { margin: '0 0 6px', fontSize: 15, fontWeight: 700, color: '#0F172A' },
  body: { margin: 0, fontSize: 13, lineHeight: 1.55, color: '#475569' },
  textBtn: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: '#2563EB',
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: 'inherit',
    textDecoration: 'underline',
  },
  link: { color: '#2563EB', fontWeight: 600 },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 10, flexShrink: 0 },
  btnPrimary: {
    background: '#2563EB',
    color: '#fff',
    border: 'none',
    padding: '10px 18px',
    borderRadius: 10,
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
    boxShadow: '0 4px 14px rgba(37,99,235,0.25)',
  },
  btnSecondary: {
    background: '#fff',
    color: '#475569',
    border: '1px solid rgba(15,23,42,0.15)',
    padding: '10px 18px',
    borderRadius: 10,
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
  },
  footnote: {
    maxWidth: 1100,
    margin: '10px auto 0',
    fontSize: 11,
    color: '#94a3b8',
    lineHeight: 1.5,
  },
};
