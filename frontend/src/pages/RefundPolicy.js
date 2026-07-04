import React from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_LAST_UPDATED } from '../constants/site';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';

export default function RefundPolicy() {
  return (
    <div style={S.page}>
      <SeoHead
        title="Refund Policy"
        path="/refund-policy"
        description="SwiftCampaign refund policy: full refund within 24 hours of your first paid subscription, plus how we handle billing errors."
      />
      <style>{`body{margin:0;font-family:'Poppins','Open Sans',system-ui,sans-serif;background:#F7F9FC;color:#0F172A;}a{text-decoration:none;}`}</style>

      <PublicHeader />

      <div style={S.container}>
        <h1 style={S.h1}>Refund Policy</h1>
        <p style={S.lead}>Last updated: {LEGAL_LAST_UPDATED}</p>

        <section style={S.section}>
          <h2 style={S.h2}>Trial period — full refund window</h2>
          <p style={S.p}>
            You can request a <strong>full refund within 24 hours</strong> of your initial paid subscription, no questions asked.
            Email us at <a href="mailto:info@sophion.co.uk" style={S.link}>info@sophion.co.uk</a> with your account email and we'll process it within one business day.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>After 24 hours</h2>
          <p style={S.p}>
            Once the 24-hour window closes, subscription charges are <strong>non-refundable</strong>.
            You can cancel anytime from the Billing page — cancellation stops future renewals, and you keep access to your current plan until the end of the period you've already paid for.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Plan changes &amp; proration</h2>
          <ul style={S.list}>
            <li><strong>Upgrade:</strong> immediate. Your card is charged the prorated difference between the unused portion of your current plan and the cost of the new plan for the same period.</li>
            <li><strong>Downgrade:</strong> takes effect on your next renewal date. You keep your current plan's features and limits until then. No refund of unused time on the higher plan is issued.</li>
            <li><strong>Plan changes are limited to once every 30 days.</strong></li>
          </ul>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Cancellation</h2>
          <p style={S.p}>
            Cancel anytime from the Billing page. Your subscription ends at the close of your current billing period — you keep access until then. We do not issue refunds for unused time beyond the 24-hour trial window.
          </p>
          <p style={S.p}>
            Changed your mind? You can <strong>reactivate</strong> from the Billing page anytime before your access ends, with no new charge.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Exceptional circumstances</h2>
          <p style={S.p}>
            If you've been billed in error, charged for a service you never used, or have any other reasonable concern, write to <a href="mailto:info@sophion.co.uk" style={S.link}>info@sophion.co.uk</a>.
            We review every request individually.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Card statements &amp; chargebacks</h2>
          <p style={S.p}>
            Charges appear as <strong>CAMPAIGNER</strong> on your card statement. Before disputing a charge with your bank, please contact support — chargebacks are costly and often resolvable directly.
          </p>
        </section>

        <div style={{ marginTop: 32 }}>
          <Link to="/" style={S.linkBtn}>Back to home →</Link>
        </div>
      </div>
    </div>
  );
}

const S = {
  page: { minHeight: '100vh', background: 'linear-gradient(180deg, #EEF4FF, #F7F9FC)' },
  nav: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 56px', background: 'rgba(255,255,255,0.7)', backdropFilter: 'blur(12px)', borderBottom: '1px solid rgba(15,23,42,0.06)' },
  logo: { fontWeight: 700, fontSize: 22, color: '#2563EB', letterSpacing: -0.5 },
  navLinks: { display: 'flex', alignItems: 'center', gap: 24 },
  navLink: { color: '#475569', fontSize: 14, fontWeight: 500 },
  container: { maxWidth: 760, margin: '0 auto', padding: '40px 24px 80px' },
  h1: { fontSize: 36, fontWeight: 700, letterSpacing: -0.5, margin: 0 },
  lead: { fontSize: 13, color: '#94a3b8', marginTop: 4, marginBottom: 24 },
  section: { marginBottom: 28 },
  h2: { fontSize: 18, fontWeight: 700, marginBottom: 8, color: '#0F172A' },
  p: { fontSize: 15, color: '#475569', lineHeight: 1.7, margin: '0 0 8px' },
  list: { fontSize: 15, color: '#475569', lineHeight: 1.7, paddingLeft: 20, margin: 0 },
  link: { color: '#2563EB', fontWeight: 600 },
  linkBtn: { display: 'inline-block', color: '#2563EB', fontWeight: 600, fontSize: 14 },
};
