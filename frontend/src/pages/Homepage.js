import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { SITE_NAME, WHO_WE_ARE, APP_EXPLANATION } from '../constants/site';


const Homepage = () => {
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const token = localStorage.getItem('token');

  useEffect(() => {
    axios.get(`${API}/plans`).then((r) => setPlans(r.data)).catch(() => setPlans([]));
  }, []);

  const choosePlan = (plan) => {
    if (plan?.slug) localStorage.setItem('pending_plan', plan.slug);
    if (token) navigate('/billing/plans');
    else navigate(`/signup?plan=${encodeURIComponent(plan.slug || '')}`);
  };

  return (
    <div style={styles.page}>
      <style>{globalCss}</style>

      <header style={styles.nav}>
        <div style={styles.logo}>Campaigner</div>
        <nav style={styles.navLinks}>
          <a href="#who-we-are" style={styles.navLink}>Who we are</a>
          <a href="#features" style={styles.navLink}>Features</a>
          <a href="#pricing" style={styles.navLink}>Pricing</a>
          <Link to="/about" style={styles.navLink}>About</Link>
          <Link to="/demo" style={styles.navLink}>Live demo</Link>
          {token ? (
            <Link to="/workspaces" style={styles.btnPrimary}>Open app</Link>
          ) : (
            <>
              <Link to="/login" style={styles.navLink}>Log in</Link>
              <Link to="/signup" style={styles.btnPrimary}>Start free</Link>
            </>
          )}
        </nav>
      </header>

      <section style={styles.hero}>
        <div style={styles.heroInner}>
          <span style={styles.eyebrow}>Email marketing, reimagined</span>
          <h1 style={styles.h1}>Send beautiful campaigns your audience actually opens.</h1>
          <p style={styles.lead}>
            Build, schedule, and track email campaigns in one workspace. AWS SES delivery,
            granular team permissions, and a drag-and-drop editor your designers will love.
          </p>
          <div style={styles.ctaRow}>
            <Link to="/signup" style={styles.btnPrimaryLg}>Start your free trial</Link>
            <Link to="/demo" style={styles.btnGhostLg}>See live demo →</Link>
          </div>
          <div style={styles.heroPreview}>
            <div style={styles.previewBar}>
              <span style={{ ...styles.dot, background: '#ef4444' }} />
              <span style={{ ...styles.dot, background: '#f59e0b' }} />
              <span style={{ ...styles.dot, background: '#10b981' }} />
              <span style={styles.previewUrl}>campaigner.app/workspaces/acme/campaigns</span>
            </div>
            <div style={styles.previewBody}>
              <div style={styles.previewSidebar}>
                {['Dashboard','Contacts','Campaigns','Templates','Members','Billing'].map(i =>
                  <div key={i} style={styles.sidebarItem}>{i}</div>
                )}
              </div>
              <div style={styles.previewMain}>
                <div style={styles.statRow}>
                  {[
                    { l: 'Sent', v: '128,402' },
                    { l: 'Open rate', v: '42.1%' },
                    { l: 'Click rate', v: '11.7%' },
                    { l: 'Unsubscribes', v: '0.4%' },
                  ].map(s => (
                    <div key={s.l} style={styles.statCard}>
                      <div style={styles.statLabel}>{s.l}</div>
                      <div style={styles.statValue}>{s.v}</div>
                    </div>
                  ))}
                </div>
                <div style={styles.chartCard}>
                  <div style={styles.chartTitle}>Campaign performance · last 30 days</div>
                  <svg viewBox="0 0 600 160" style={{ width: '100%', height: 160 }}>
                    <defs>
                      <linearGradient id="grad" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#2563EB" stopOpacity="0.4" />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d="M0 130 L50 110 L100 120 L150 80 L200 95 L250 60 L300 70 L350 40 L400 55 L450 30 L500 45 L550 20 L600 35 L600 160 L0 160 Z" fill="url(#grad)" />
                    <path d="M0 130 L50 110 L100 120 L150 80 L200 95 L250 60 L300 70 L350 40 L400 55 L450 30 L500 45 L550 20 L600 35" fill="none" stroke="#2563EB" strokeWidth="2.5" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="who-we-are" style={styles.section}>
        <h2 style={styles.h2}>Who we are</h2>
        <div style={styles.aboutCard}>
          <p style={styles.aboutLead}>{WHO_WE_ARE}</p>
          <p style={styles.aboutBody}>{APP_EXPLANATION}</p>
          <Link to="/about" style={styles.aboutLink}>Read more about {SITE_NAME} →</Link>
        </div>
      </section>

      <section id="features" style={styles.section}>
        <h2 style={styles.h2}>Everything you need to scale your email program</h2>
        <div style={styles.featureGrid}>
          {[
            { t: 'Drag-and-drop editor', d: 'Powered by GrapesJS. Build responsive emails without HTML.', i: '✏️' },
            { t: 'AWS SES delivery', d: 'Industry-grade deliverability with per-workspace sender identities.', i: '✉️' },
            { t: 'Team permissions', d: 'Granular role-based access — invite teammates without giving them the keys.', i: '🛡️' },
            { t: 'Smart segments', d: 'Tag contacts and target the right audience for every campaign.', i: '🎯' },
            { t: 'Schedule & automate', d: 'Send instantly or schedule campaigns for the perfect moment.', i: '⏱️' },
            { t: 'Real-time analytics', d: 'Opens, clicks, bounces, unsubscribes — all in one dashboard.', i: '📈' },
          ].map(f => (
            <div key={f.t} style={styles.featureCard}>
              <div style={styles.featureIcon}>{f.i}</div>
              <h3 style={styles.featureTitle}>{f.t}</h3>
              <p style={styles.featureDesc}>{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" style={styles.section}>
        <h2 style={styles.h2}>Simple, transparent pricing</h2>
        <p style={styles.lead2}>Start free. Upgrade when you grow.</p>
        <div style={styles.pricingGrid}>
          {(plans.length ? plans : fallbackPlans).map((p) => (
            <div key={p.id || p.slug} style={{ ...styles.priceCard, ...(p.featured ? styles.priceCardFeatured : {}) }}>
              {p.featured && <div style={styles.featuredTag}>Most popular</div>}
              <h3 style={styles.priceName}>{p.name}</h3>
              <div style={styles.priceAmount}>
                <span style={styles.priceCurrency}>{currencySymbol(p.currency)}</span>
                <span style={styles.priceNumber}>{(p.price_cents ?? p.price * 100) / 100}</span>
                <span style={styles.pricePeriod}>/{p.interval || 'month'}</span>
              </div>
              <p style={styles.priceDesc}>{p.description}</p>
              <ul style={styles.priceList}>
                {(p.features || []).map((f, idx) => <li key={idx} style={styles.priceListItem}>✓ {f}</li>)}
                {p.contacts_limit ? <li style={styles.priceListItem}>✓ {Number(p.contacts_limit).toLocaleString()} contacts</li> : null}
                {p.emails_per_month_limit ? <li style={styles.priceListItem}>✓ {Number(p.emails_per_month_limit).toLocaleString()} emails / month</li> : null}
              </ul>
              <button onClick={() => choosePlan(p)} style={{ ...styles.btnPrimary, width: '100%', textAlign: 'center', border: 'none', cursor: 'pointer' }}>
                Get started
              </button>
            </div>
          ))}
        </div>
      </section>

      <section style={{ ...styles.section, ...styles.ctaSection }}>
        <h2 style={{ ...styles.h2, color: '#fff' }}>Ready to send your first campaign?</h2>
        <p style={{ ...styles.lead2, color: 'rgba(255,255,255,0.85)' }}>Free 14-day trial. No credit card required.</p>
        <Link to="/signup" style={styles.btnWhiteLg}>Create your free account</Link>
      </section>

      <footer style={styles.footer}>
        <div>© {new Date().getFullYear()} Campaigner. Crafted with care.</div>
        <div style={styles.footerLinks}>
          <Link to="/about" style={styles.footerLink}>About</Link>
          <Link to="/demo" style={styles.footerLink}>Demo</Link>
          <Link to="/login" style={styles.footerLink}>Login</Link>
          <Link to="/signup" style={styles.footerLink}>Sign up</Link>
          <Link to="/privacy-policy" style={styles.footerLink}>Privacy</Link>
          <Link to="/refund-policy" style={styles.footerLink}>Refund policy</Link>
        </div>
      </footer>
    </div>
  );
};

const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const fallbackPlans = [
  { slug: 'starter', name: 'Starter', price_cents: 0, interval: 'month', description: 'For solo creators getting started.', features: ['1 workspace', '500 contacts', '2,500 emails / month'] },
  { slug: 'growth', name: 'Growth', price_cents: 2900, interval: 'month', description: 'For growing teams that need more.', features: ['3 workspaces', '10,000 contacts', '50,000 emails / month', 'Team permissions'], featured: true },
  { slug: 'scale', name: 'Scale', price_cents: 9900, interval: 'month', description: 'For businesses scaling fast.', features: ['Unlimited workspaces', '100,000 contacts', '500,000 emails / month', 'Priority support'] },
];

const globalCss = `
  body { margin: 0; font-family: 'Poppins', 'Open Sans', system-ui, sans-serif; background: #F7F9FC; color: #0F172A; }
  a { text-decoration: none; }
  @media (max-width: 900px) {
    .hero-h1 { font-size: 38px !important; }
  }
`;

const styles = {
  page: { minHeight: '100vh', background: 'linear-gradient(180deg, #EEF4FF 0%, #F7F9FC 60%, #FFFFFF 100%)' },
  nav: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 56px', position: 'sticky', top: 0, backdropFilter: 'blur(12px)', background: 'rgba(255,255,255,0.7)', zIndex: 30, borderBottom: '1px solid rgba(15,23,42,0.06)' },
  logo: { fontFamily: 'Poppins, sans-serif', fontWeight: 700, fontSize: 22, color: '#2563EB', letterSpacing: -0.5 },
  navLinks: { display: 'flex', alignItems: 'center', gap: 24 },
  navLink: { color: '#475569', fontSize: 14, fontWeight: 500 },
  btnPrimary: { background: '#2563EB', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 600, fontSize: 14, boxShadow: '0 6px 20px rgba(37,99,235,0.25)' },
  btnPrimaryLg: { background: '#2563EB', color: '#fff', padding: '14px 26px', borderRadius: 12, fontWeight: 600, fontSize: 16, boxShadow: '0 10px 30px rgba(37,99,235,0.35)' },
  btnGhostLg: { color: '#2563EB', padding: '14px 22px', borderRadius: 12, fontWeight: 600, fontSize: 16, border: '1px solid rgba(37,99,235,0.25)', background: 'rgba(255,255,255,0.6)' },
  btnWhiteLg: { background: '#fff', color: '#2563EB', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: 16, display: 'inline-block', marginTop: 16 },
  hero: { padding: '80px 24px 60px' },
  heroInner: { maxWidth: 1100, margin: '0 auto', textAlign: 'center' },
  eyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'rgba(37,99,235,0.1)', color: '#2563EB', fontWeight: 600, fontSize: 13, letterSpacing: 0.3 },
  h1: { fontSize: 56, lineHeight: 1.08, fontWeight: 700, margin: '20px auto 18px', maxWidth: 880, letterSpacing: -1.2 },
  lead: { fontSize: 18, color: '#475569', maxWidth: 700, margin: '0 auto 36px', lineHeight: 1.6 },
  ctaRow: { display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 56, flexWrap: 'wrap' },
  heroPreview: { background: 'rgba(255,255,255,0.7)', backdropFilter: 'blur(20px)', border: '1px solid rgba(15,23,42,0.06)', borderRadius: 18, boxShadow: '0 30px 80px rgba(15,23,42,0.12)', overflow: 'hidden', textAlign: 'left' },
  previewBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid rgba(15,23,42,0.06)' },
  dot: { width: 10, height: 10, borderRadius: '50%' },
  previewUrl: { marginLeft: 16, fontSize: 12, color: '#94a3b8' },
  previewBody: { display: 'grid', gridTemplateColumns: '180px 1fr', minHeight: 360 },
  previewSidebar: { padding: 16, borderRight: '1px solid rgba(15,23,42,0.06)', background: 'rgba(247,249,252,0.6)' },
  sidebarItem: { padding: '8px 10px', fontSize: 13, color: '#475569', borderRadius: 8 },
  previewMain: { padding: 20 },
  statRow: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 },
  statCard: { background: '#fff', borderRadius: 12, padding: 14, border: '1px solid rgba(15,23,42,0.06)' },
  statLabel: { fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  statValue: { fontSize: 22, fontWeight: 700, marginTop: 4 },
  chartCard: { background: '#fff', borderRadius: 12, padding: 16, border: '1px solid rgba(15,23,42,0.06)' },
  chartTitle: { fontSize: 13, color: '#475569', fontWeight: 600, marginBottom: 8 },
  section: { padding: '80px 24px', maxWidth: 1100, margin: '0 auto' },
  aboutCard: {
    maxWidth: 720,
    margin: '0 auto',
    background: 'rgba(255,255,255,0.85)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(37,99,235,0.15)',
    borderRadius: 18,
    padding: '32px 36px',
    textAlign: 'center',
  },
  aboutLead: { fontSize: 17, color: '#0F172A', lineHeight: 1.65, margin: '0 0 16px', fontWeight: 600 },
  aboutBody: { fontSize: 15, color: '#475569', lineHeight: 1.7, margin: '0 0 20px' },
  aboutLink: { color: '#2563EB', fontWeight: 600, fontSize: 14 },
  h2: { fontSize: 36, fontWeight: 700, textAlign: 'center', marginBottom: 16, letterSpacing: -0.5 },
  lead2: { fontSize: 17, color: '#475569', textAlign: 'center', marginBottom: 40 },
  featureGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 },
  featureCard: { background: 'rgba(255,255,255,0.7)', backdropFilter: 'blur(12px)', border: '1px solid rgba(15,23,42,0.06)', borderRadius: 16, padding: 28 },
  featureIcon: { fontSize: 32, marginBottom: 12 },
  featureTitle: { fontSize: 18, fontWeight: 700, marginBottom: 8 },
  featureDesc: { fontSize: 14, color: '#475569', lineHeight: 1.6 },
  pricingGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 },
  priceCard: { background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(12px)', border: '1px solid rgba(15,23,42,0.08)', borderRadius: 18, padding: 28, position: 'relative', display: 'flex', flexDirection: 'column' },
  priceCardFeatured: { border: '2px solid #2563EB', boxShadow: '0 20px 50px rgba(37,99,235,0.18)' },
  featuredTag: { position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)', background: '#2563EB', color: '#fff', padding: '4px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.4 },
  priceName: { fontSize: 18, fontWeight: 700, marginBottom: 8 },
  priceAmount: { display: 'flex', alignItems: 'baseline', gap: 4, marginBottom: 8 },
  priceCurrency: { fontSize: 18, color: '#475569' },
  priceNumber: { fontSize: 40, fontWeight: 700, letterSpacing: -1 },
  pricePeriod: { fontSize: 14, color: '#94a3b8' },
  priceDesc: { fontSize: 13, color: '#475569', marginBottom: 16 },
  priceList: { listStyle: 'none', padding: 0, margin: '0 0 24px 0', flex: 1 },
  priceListItem: { fontSize: 14, color: '#0F172A', padding: '6px 0' },
  ctaSection: { background: 'linear-gradient(135deg, #2563EB, #DC2626)', color: '#fff', borderRadius: 24, maxWidth: 1100, marginInline: 'auto', marginBottom: 80, textAlign: 'center', padding: '64px 24px' },
  footer: { padding: '28px 56px', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid rgba(15,23,42,0.06)', color: '#94a3b8', fontSize: 13, flexWrap: 'wrap', gap: 12 },
  footerLinks: { display: 'flex', gap: 16 },
  footerLink: { color: '#475569' },
};

export default Homepage;
