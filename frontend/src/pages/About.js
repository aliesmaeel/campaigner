import React from 'react';
import { Link } from 'react-router-dom';
import { SITE_NAME, CONTACT_EMAIL, WHO_WE_ARE, APP_EXPLANATION, LEGAL_LAST_UPDATED } from '../constants/site';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useTheme } from '../hooks/useTheme';
import { publicAboutStyles as S } from '../styles/publicPageStyles';

/**
 * Public “about” page — helps reviewers (e.g. Amazon SES production access)
 * understand what the product is and how email is used.
 */
export default function About() {
  const { isDark } = useTheme();

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={S.page}>
      <SeoHead
        title="About"
        path="/about"
        description={`Learn about ${SITE_NAME}: a UK-based email marketing platform for small businesses, with Amazon SES delivery, unsubscribe handling, and team workspaces.`}
      />
      <PublicHeader />

      <div style={S.container}>
        <span style={S.eyebrow}>About this service</span>
        <h1 style={S.h1}>Who we are &amp; what we build</h1>
        <p style={S.lead}>Last updated: {LEGAL_LAST_UPDATED}</p>

        <section style={S.section}>
          <h2 style={S.h2}>Who we are</h2>
          <p style={S.p}>{WHO_WE_ARE}</p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>What is {SITE_NAME}?</h2>
          <p style={S.p}>{APP_EXPLANATION}</p>
        </section>

        <section style={S.highlight}>
          <p style={S.highlightText}>
            <strong>How we send email:</strong> outbound mail is delivered through{' '}
            <strong>Amazon SES (Simple Email Service)</strong>. We are not a bulk spam tool — every recipient must have a
            lawful relationship with the sender, and every marketing email includes a working unsubscribe link.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Who uses it</h2>
          <p style={S.p}>
            Small and medium businesses, marketing teams, and independent creators who need a simple alternative to larger
            ESPs. Each customer operates their own workspace with their own contact lists and sender identity (verified domain
            or email address in SES).
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Types of email we send</h2>
          <ul style={S.list}>
            <li>
              <strong>Transactional / account email</strong> — registration confirmation, password reset, billing receipts,
              and service notifications sent by {SITE_NAME} to our own users.
            </li>
            <li>
              <strong>Marketing campaigns</strong> — newsletters and promotional content sent by our customers to contacts who
              have subscribed or otherwise lawfully agreed to receive mail. Content is created by the customer; we provide
              delivery infrastructure only.
            </li>
          </ul>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>How recipients opt in</h2>
          <p style={S.p}>
            Customers are responsible for collecting consent or another valid legal basis under UK/EU law (and local law
            elsewhere). Typical sources include website sign-up forms, checkout opt-in, and imported lists where permission
            was already obtained. We prohibit purchased or scraped lists in our acceptable use expectations.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Unsubscribe &amp; complaints</h2>
          <p style={S.p}>
            Every campaign template supports an unsubscribe link (merge tag <code style={S.code}>{'{{unsubscribe_url}}'}</code>).
            When a recipient unsubscribes, they are added to a suppression list and will not receive further campaigns from
            that workspace. Bounces and spam complaints from SES webhooks are recorded and suppress future sends automatically.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Sending volume &amp; infrastructure</h2>
          <p style={S.p}>
            Mail is sent via AWS SES from verified identities. Sending limits follow the customer’s subscription plan and
            SES account quotas. We monitor bounce and complaint rates to protect deliverability for all users.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Website &amp; application</h2>
          <p style={S.p}>
            This domain hosts our marketing site (features, pricing, demo), legal pages, and the logged-in application
            (workspaces, contacts, campaigns, templates, analytics, billing). A{' '}
            <Link to="/demo" style={S.link}>live demo</Link> is available without an account.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Contact</h2>
          <p style={S.p}>
            Operator: {SITE_NAME}<br />
            Contact us: <a href={`mailto:${CONTACT_EMAIL}`} style={S.link}>{CONTACT_EMAIL}</a><br />
            Privacy: <Link to="/privacy-policy" style={S.link}>Privacy Policy</Link>
          </p>
        </section>

        <div style={S.ctaRow}>
          <Link to="/signup" style={S.btnPrimaryLg}>Create free account</Link>
          <Link to="/privacy-policy" style={S.btnGhost}>Privacy Policy</Link>
        </div>
      </div>
    </div>
  );
}
