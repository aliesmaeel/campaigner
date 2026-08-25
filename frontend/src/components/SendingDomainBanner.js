import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Banner shown when workspace sending domain is not verified.
 * Hidden while status is still loading so verified workspaces do not flash this warning.
 */
export default function SendingDomainBanner({ status, compact }) {
  if (!status || status.verified) {
    return null;
  }

  const setupPath = '/email-setup';
  const domain = status?.domain;
  const verificationStatus = status?.verification_status;

  if (compact) {
    return (
      <div
        className="camp-card"
        style={{
          marginBottom: 16,
          padding: '12px 16px',
          borderLeft: '4px solid #f59e0b',
          background: 'rgba(245, 158, 11, 0.08)',
        }}
      >
        <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>
          {domain
            ? `Domain ${domain} is ${verificationStatus === 'pending' ? 'pending verification' : 'not verified yet'}.`
            : 'Set up your sending domain before you can send campaigns.'}
          {' '}
          <Link to={setupPath} style={{ color: 'var(--accent, #f09e2e)', fontWeight: 600 }}>
            Email setup →
          </Link>
        </span>
      </div>
    );
  }

  return (
    <div
      className="camp-card"
      style={{
        marginBottom: 20,
        borderLeft: '4px solid #f59e0b',
        background: 'rgba(245, 158, 11, 0.08)',
      }}
    >
      <h3 className="camp-card__title" style={{ marginBottom: 8 }}>Email sending not ready</h3>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.6 }}>
        {domain ? (
          <>
            You added <strong>{domain}</strong> but Amazon SES has not confirmed your DNS records yet.
            Campaigns can be drafted and designed, but sending stays disabled until verification succeeds.
          </>
        ) : (
          <>
            Before you send campaigns, verify a domain you own (e.g. <code>yourbrand.com</code>).
            Add the DNS records we provide, then refresh verification status.
          </>
        )}
      </p>
      <Link to={setupPath} className="btn btn--primary btn--sm">
        Open email setup
      </Link>
    </div>
  );
}
