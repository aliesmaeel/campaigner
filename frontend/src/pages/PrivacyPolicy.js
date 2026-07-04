import React from 'react';
import { Link } from 'react-router-dom';
import { SITE_NAME, CONTACT_EMAIL, WHO_WE_ARE, APP_EXPLANATION, LEGAL_LAST_UPDATED } from '../constants/site';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useTheme } from '../hooks/useTheme';
import { publicLegalStyles as S } from '../styles/publicPageStyles';

export default function PrivacyPolicy() {
  const { isDark } = useTheme();

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={S.page}>
      <SeoHead
        title="Privacy Policy"
        path="/privacy-policy"
        description={`Privacy policy for ${SITE_NAME}: how we collect, use, and protect personal data when you use our email marketing platform.`}
      />
      <PublicHeader />

      <div style={S.container}>
        <h1 style={S.h1}>Privacy Policy</h1>
        <p style={S.lead}>Last updated: {LEGAL_LAST_UPDATED}</p>

        <section style={S.section}>
          <h2 style={S.h2}>Who we are</h2>
          <p style={S.p}>{WHO_WE_ARE}</p>
          <p style={S.p}>
            {SITE_NAME} (“we”, “us”) is the data controller for personal data processed when you use this website and our
            SaaS application. For privacy enquiries contact{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} style={S.link}>{CONTACT_EMAIL}</a>.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>What {SITE_NAME} does</h2>
          <p style={S.p}>{APP_EXPLANATION}</p>
          <p style={S.p}>
            We process account data for our customers and, on their instructions, contact data for their subscribers.
            Delivery uses Amazon Simple Email Service (AWS SES).
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Data we collect</h2>
          <ul style={S.list}>
            <li><strong>Account data:</strong> name, email address, password hash, billing details (via our payment provider), workspace membership.</li>
            <li><strong>Usage data:</strong> login timestamps, IP address, device/browser type, actions within the app (for security and support).</li>
            <li><strong>Contact lists:</strong> email addresses and optional fields uploaded by customers for their campaigns.</li>
            <li><strong>Email engagement:</strong> opens, clicks, bounces, complaints, and unsubscribe events for campaigns sent through the platform.</li>
            <li><strong>Support communications:</strong> messages you send to {CONTACT_EMAIL}.</li>
          </ul>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Legal bases (UK GDPR)</h2>
          <ul style={S.list}>
            <li><strong>Contract:</strong> to provide the service you sign up for.</li>
            <li><strong>Legitimate interests:</strong> security, fraud prevention, improving the product, and telling existing customers about important service changes (balanced against your rights).</li>
            <li><strong>Consent:</strong> where required for optional cookies/analytics, and for marketing emails we send to you (you may withdraw consent anytime).</li>
            <li><strong>Legal obligation:</strong> tax, accounting, and regulatory requests.</li>
          </ul>
          <p style={S.p}>
            Our customers are responsible for having a lawful basis to email their contacts (e.g. consent or legitimate interest
            with appropriate safeguards). We act as a processor for contact data they upload.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Email sending &amp; AWS SES</h2>
          <p style={S.p}>
            Outbound mail is delivered via AWS SES. Each campaign includes an unsubscribe mechanism. We maintain suppression
            lists for bounces, complaints, and unsubscribes. Email content is stored so customers can edit templates and review
            campaign history.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>How long we keep data</h2>
          <p style={S.p}>
            We retain account data while your subscription is active and for a reasonable period afterward (typically up to
            24 months) for legal and support purposes. Contact and campaign data can be deleted by workspace owners; backup
            retention may apply for a limited period.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Sharing &amp; international transfers</h2>
          <p style={S.p}>
            We use trusted subprocessors including AWS (hosting and email), payment processors, and infrastructure providers.
            Some processing may occur outside the UK/EEA; where it does, we rely on appropriate safeguards such as UK IDTA /
            Standard Contractual Clauses as applicable.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Your rights</h2>
          <p style={S.p}>
            If you are in the UK or EEA you may have the right to access, rectify, erase, restrict, object, and port your
            personal data, and to withdraw consent where processing is consent-based. You may lodge a complaint with the UK
            Information Commissioner’s Office (ICO) at <a href="https://ico.org.uk" style={S.link} target="_blank" rel="noopener noreferrer">ico.org.uk</a>.
            To exercise your rights, email <a href={`mailto:${CONTACT_EMAIL}`} style={S.link}>{CONTACT_EMAIL}</a>.
          </p>
        </section>

        <section id="cookies" style={S.section}>
          <h2 style={S.h2}>Cookies &amp; similar technologies</h2>
          <p style={S.p}>
            Under UK law (PECR and UK GDPR), we must tell you about cookies and similar storage on your device.
          </p>
          <ul style={S.list}>
            <li>
              <strong>Essential (always on):</strong> authentication token, workspace selection, theme preference, cookie
              consent choice, and checkout plan selection. These are required for the site to function.
            </li>
            <li>
              <strong>Optional analytics:</strong> we do not load third-party analytics unless you click “Accept all” on our
              cookie banner. You can choose “Essential only” at any time; clear site data in your browser to reset the banner.
            </li>
          </ul>
          <p style={S.p}>
            We do not use advertising or cross-site tracking cookies on this marketing site.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Security</h2>
          <p style={S.p}>
            We use encryption in transit (HTTPS), access controls, and industry-standard practices to protect your data.
            No method of transmission over the Internet is 100% secure; please use a strong, unique password.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Children</h2>
          <p style={S.p}>
            {SITE_NAME} is a business service not directed at children under 16. We do not knowingly collect their data.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Changes</h2>
          <p style={S.p}>
            We may update this policy. Material changes will be posted on this page with a new “Last updated” date.
          </p>
        </section>

        <div style={{ marginTop: 32, display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <Link to="/about" style={S.linkBtn}>About {SITE_NAME} →</Link>
          <Link to="/" style={S.linkBtn}>Back to home →</Link>
        </div>
      </div>
    </div>
  );
}
