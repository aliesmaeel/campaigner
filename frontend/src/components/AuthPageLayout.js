import React from 'react';
import PublicHeader from './PublicHeader';

/** Login, signup, and password pages — site header + compact centered card. */
export default function AuthPageLayout({ children }) {
  return (
    <div className="luxury-login luxury-login--with-header">
      <PublicHeader minimal />
      <div className="luxury-container">
        {children}
      </div>
      <div className="luxury-decoration" aria-hidden="true">
        <div className="luxury-shape luxury-shape-1" />
        <div className="luxury-shape luxury-shape-2" />
        <div className="luxury-shape luxury-shape-3" />
      </div>
    </div>
  );
}
