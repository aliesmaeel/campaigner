import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useTheme } from '../hooks/useTheme';

const Demo = () => {
  const [active, setActive] = useState('campaigns');
  const { isDark } = useTheme();

  const tabs = [
    { id: 'campaigns', label: 'Campaigns' },
    { id: 'editor', label: 'Email editor' },
    { id: 'contacts', label: 'Contacts' },
    { id: 'analytics', label: 'Analytics' },
  ];

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={styles.page}>
      <SeoHead
        title="Live demo"
        path="/demo"
        description="Explore the SwiftCampaign workspace with a read-only demo — campaigns, drag-and-drop email editor, contacts, and engagement analytics. No signup required."
      />
      <style>{demoCss}</style>

      <PublicHeader />

      <div style={styles.hero} className="demo-hero">
        <span style={styles.eyebrow}>Live demo</span>
        <h1 style={styles.h1} className="demo-h1">Explore the workspace — no signup required</h1>
        <p style={styles.lead}>
          This is a read-only preview. Switch tabs below to see what teams actually build inside SwiftCampaign.
        </p>
      </div>

      <div style={styles.demoFrame} className="demo-frame">
        <div style={styles.frameTopbar} className="demo-frame-topbar">
          <div style={styles.tabRow} className="demo-tab-row">
            {tabs.map(t => (
              <button
                key={t.id}
                onClick={() => setActive(t.id)}
                style={{ ...styles.tabBtn, ...(active === t.id ? styles.tabBtnActive : {}) }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Link to="/signup" style={styles.btnPrimary} className="demo-try-btn">Try it free</Link>
        </div>

        <div style={styles.frameBody} className="demo-frame-body">
          {active === 'campaigns' && <CampaignsView />}
          {active === 'editor' && <EditorView />}
          {active === 'contacts' && <ContactsView />}
          {active === 'analytics' && <AnalyticsView />}
        </div>
      </div>

      <div style={styles.footerCTA}>
        <h2 style={styles.h2} className="demo-h2">Like what you see?</h2>
        <p style={styles.lead2}>Set up your workspace in under two minutes.</p>
        <Link to="/signup" style={styles.btnPrimaryLg}>Create your free account</Link>
      </div>
    </div>
  );
};

const CampaignsView = () => (
  <div>
    <div style={styles.toolbar} className="demo-toolbar">
      <h3 style={styles.viewTitle}>Campaigns</h3>
      <div style={{ ...styles.btnPrimary, opacity: 0.85 }}>+ New campaign</div>
    </div>
    <div className="demo-table-wrap">
      <table style={styles.table}>
        <thead>
          <tr style={styles.trHead}>
            <th style={styles.th}>Name</th>
            <th style={styles.th}>Status</th>
            <th style={styles.th}>Sent</th>
            <th style={styles.th}>Open rate</th>
            <th style={styles.th}>Click rate</th>
          </tr>
        </thead>
        <tbody>
          {[
            { n: 'Spring Sale 2026', s: 'Sent', sent: '12,402', o: '46.3%', c: '12.1%' },
            { n: 'Welcome series · v3', s: 'Sending', sent: '4,128', o: '52.1%', c: '18.7%' },
            { n: 'May product update', s: 'Scheduled', sent: '—', o: '—', c: '—' },
            { n: 'Re-engagement Q2', s: 'Draft', sent: '—', o: '—', c: '—' },
          ].map((r, i) => (
            <tr key={i} style={styles.tr}>
              <td style={styles.td}>{r.n}</td>
              <td style={styles.td}><span style={badge(r.s)}>{r.s}</span></td>
              <td style={styles.td}>{r.sent}</td>
              <td style={styles.td}>{r.o}</td>
              <td style={styles.td}>{r.c}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const EditorView = () => (
  <div style={styles.editorGrid} className="demo-editor-grid">
    <div style={styles.panel}>
      <div style={styles.panelTitle}>Blocks</div>
      {['Hero', 'Text', 'Image', 'Button', 'Divider', 'Spacer', 'Columns', 'Footer'].map(b =>
        <div key={b} style={styles.blockChip}>{b}</div>
      )}
    </div>
    <div style={styles.canvas}>
      <div style={styles.emailWrap}>
        <div style={styles.emailHero}>Spring is here ☀️</div>
        <div style={styles.emailBody}>
          Hi {'{{name}}'}, your favorite picks are back — and they're 25% off this week only.
        </div>
        <div style={styles.emailButton}>Shop the sale →</div>
        <div style={styles.emailFooter}>Unsubscribe · Manage preferences</div>
      </div>
    </div>
    <div style={styles.panel}>
      <div style={styles.panelTitle}>Properties</div>
      <Field label="Subject" value="Spring savings inside ☀️" />
      <Field label="Preheader" value="Up to 25% off — ends Friday" />
      <Field label="From" value="hello@acme.com" />
      <Field label="Reply-to" value="support@acme.com" />
    </div>
  </div>
);

const ContactsView = () => (
  <div>
    <div style={styles.toolbar} className="demo-toolbar">
      <h3 style={styles.viewTitle}>Contacts <span style={styles.muted}>· 24,108</span></h3>
      <div style={styles.tagRow} className="demo-tag-row">
        <div style={styles.tagPill}>VIP · 1,204</div>
        <div style={styles.tagPill}>Newsletter · 18,902</div>
        <div style={styles.tagPill}>Cold · 4,002</div>
      </div>
    </div>
    <div className="demo-table-wrap">
      <table style={styles.table}>
        <thead>
          <tr style={styles.trHead}>
            <th style={styles.th}>Email</th>
            <th style={styles.th}>Name</th>
            <th style={styles.th}>Tags</th>
            <th style={styles.th}>Status</th>
            <th style={styles.th}>Joined</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['sarah.l@acme.com', 'Sarah Lin', 'VIP, Newsletter', 'Subscribed', '2026-01-12'],
            ['m.delgado@startup.io', 'Marco Delgado', 'Newsletter', 'Subscribed', '2026-02-04'],
            ['priya@studio.dev', 'Priya R.', 'Cold', 'Unsubscribed', '2025-11-30'],
            ['alex@founders.club', 'Alex Müller', 'VIP', 'Subscribed', '2025-09-18'],
          ].map((row, i) => (
            <tr key={i} style={styles.tr}>{row.map((c, j) => <td key={j} style={styles.td}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const AnalyticsView = () => (
  <div>
    <div style={styles.statRow} className="demo-stat-row">
      {[
        { l: 'Total sends', v: '342,981' },
        { l: 'Avg. open rate', v: '44.6%' },
        { l: 'Avg. click rate', v: '13.2%' },
        { l: 'Active subscribers', v: '21,308' },
      ].map(s => (
        <div key={s.l} style={styles.statCard} className="demo-stat-card">
          <div style={styles.statLabel}>{s.l}</div>
          <div style={styles.statValue} className="demo-stat-value">{s.v}</div>
        </div>
      ))}
    </div>
    <div style={{ ...styles.panel, padding: 20, marginTop: 16 }}>
      <div style={styles.panelTitle}>Engagement · last 90 days</div>
      <svg viewBox="0 0 600 200" style={{ width: '100%', height: 220 }} className="demo-chart">
        <defs>
          <linearGradient id="g2" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 170 L40 150 L80 160 L120 110 L160 130 L200 90 L240 100 L280 60 L320 80 L360 50 L400 70 L440 30 L480 55 L520 25 L560 40 L600 20 L600 200 L0 200 Z" fill="url(#g2)" />
        <path d="M0 170 L40 150 L80 160 L120 110 L160 130 L200 90 L240 100 L280 60 L320 80 L360 50 L400 70 L440 30 L480 55 L520 25 L560 40 L600 20" fill="none" stroke="#2563EB" strokeWidth="2.5" />
      </svg>
    </div>
  </div>
);

const Field = ({ label, value }) => (
  <div style={{ marginTop: 12 }}>
    <div style={{ fontSize: 11, color: 'var(--pub-text-subtle)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 13, padding: '8px 10px', background: 'var(--pub-card-bg)', border: '1px solid var(--pub-border-md)', borderRadius: 8, marginTop: 4, color: 'var(--pub-text)' }}>{value}</div>
  </div>
);

const badge = (s) => {
  const map = {
    Sent: { background: 'rgba(16,185,129,0.1)', color: '#059669' },
    Sending: { background: 'rgba(37,99,235,0.1)', color: '#2563EB' },
    Scheduled: { background: 'rgba(245,158,11,0.12)', color: '#b45309' },
    Draft: { background: 'rgba(100,116,139,0.12)', color: '#475569' },
  };
  return { ...map[s], padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600 };
};

const demoCss = `
  .demo-table-wrap {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .demo-table-wrap table {
    min-width: 560px;
  }
  @media (max-width: 900px) {
    .demo-h1 { font-size: 28px !important; letter-spacing: -0.5px !important; }
    .demo-h2 { font-size: 24px !important; }
    .demo-frame {
      margin-left: 16px !important;
      margin-right: 16px !important;
      border-radius: 16px !important;
    }
    .demo-frame-topbar {
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 12px;
      padding: 12px !important;
    }
    .demo-tab-row {
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      flex-wrap: nowrap;
      gap: 4px;
      padding-bottom: 2px;
    }
    .demo-tab-row button {
      flex-shrink: 0;
      white-space: nowrap;
      padding: 8px 12px !important;
      font-size: 13px !important;
    }
    .demo-try-btn {
      text-align: center;
      display: block;
    }
    .demo-frame-body {
      padding: 16px !important;
      min-height: 0 !important;
    }
    .demo-toolbar {
      flex-direction: column !important;
      align-items: flex-start !important;
      gap: 12px;
    }
    .demo-tag-row {
      flex-wrap: wrap;
    }
    .demo-editor-grid {
      grid-template-columns: 1fr !important;
      min-height: 0 !important;
    }
    .demo-stat-row {
      grid-template-columns: repeat(2, 1fr) !important;
      gap: 8px !important;
    }
    .demo-stat-card { padding: 12px !important; min-width: 0; }
    .demo-stat-value { font-size: 18px !important; }
    .demo-chart { height: 160px !important; }
  }
`;

const styles = {
  page: { minHeight: '100vh', background: 'var(--pub-page-bg)' },
  nav: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 56px', background: 'var(--pub-header-bg)', backdropFilter: 'blur(12px)', borderBottom: '1px solid var(--pub-border)' },
  logo: { fontWeight: 700, fontSize: 22, color: '#2563EB', letterSpacing: -0.5 },
  navLinks: { display: 'flex', alignItems: 'center', gap: 24 },
  navLink: { color: 'var(--pub-text-muted)', fontSize: 14, fontWeight: 500 },
  btnPrimary: { background: '#2563EB', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 600, fontSize: 14, boxShadow: '0 6px 20px rgba(37,99,235,0.25)' },
  btnPrimaryLg: { background: '#2563EB', color: '#fff', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: 16, display: 'inline-block', marginTop: 12 },
  hero: { textAlign: 'center', padding: '64px 24px 24px' },
  eyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft)', color: '#2563EB', fontWeight: 600, fontSize: 13 },
  h1: { fontSize: 44, fontWeight: 700, margin: '16px auto 12px', maxWidth: 760, letterSpacing: -1 },
  lead: { fontSize: 17, color: 'var(--pub-text-muted)', maxWidth: 640, margin: '0 auto 24px' },
  demoFrame: { maxWidth: 1180, margin: '0 auto 80px', background: 'var(--pub-surface-strong)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 20, boxShadow: 'var(--pub-shadow-lg)', overflow: 'hidden' },
  frameTopbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--pub-border)', background: 'var(--pub-surface-muted)' },
  tabRow: { display: 'flex', gap: 4, minWidth: 0 },
  tabBtn: { background: 'transparent', border: 'none', padding: '8px 16px', fontSize: 14, fontWeight: 500, color: 'var(--pub-text-muted)', borderRadius: 8, cursor: 'pointer' },
  tabBtnActive: { background: 'var(--pub-card-bg)', color: '#2563EB', boxShadow: '0 4px 14px rgba(37,99,235,0.18)' },
  frameBody: { padding: 24, minHeight: 480 },
  toolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 12, flexWrap: 'wrap' },
  viewTitle: { fontSize: 20, fontWeight: 700, margin: 0 },
  muted: { color: 'var(--pub-text-subtle)', fontWeight: 500, fontSize: 14, marginLeft: 8 },
  table: { width: '100%', borderCollapse: 'separate', borderSpacing: 0 },
  trHead: { background: 'var(--pub-surface-muted)' },
  th: { textAlign: 'left', padding: '12px 14px', fontSize: 12, color: 'var(--pub-text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: 600, borderBottom: '1px solid var(--pub-border)', whiteSpace: 'nowrap' },
  tr: { borderBottom: '1px solid var(--pub-border-light)' },
  td: { padding: '14px', fontSize: 14, color: 'var(--pub-text)', borderBottom: '1px solid var(--pub-border-light)', whiteSpace: 'nowrap' },
  panel: { background: 'var(--pub-surface-muted)', borderRadius: 12, padding: 14, border: '1px solid var(--pub-border)' },
  panelTitle: { fontSize: 12, color: 'var(--pub-text-subtle)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700, marginBottom: 10 },
  blockChip: { padding: '8px 12px', background: 'var(--pub-card-bg)', borderRadius: 8, fontSize: 13, marginBottom: 6, border: '1px solid var(--pub-border)' },
  editorGrid: { display: 'grid', gridTemplateColumns: '220px 1fr 280px', gap: 16, minHeight: 480 },
  canvas: { background: 'var(--pub-surface-input)', borderRadius: 12, padding: 24, display: 'flex', justifyContent: 'center' },
  emailWrap: { width: '100%', maxWidth: 480, background: 'var(--pub-card-bg)', borderRadius: 12, overflow: 'hidden', boxShadow: 'var(--pub-shadow-md)' },
  emailHero: { padding: '40px 24px', background: 'linear-gradient(135deg, #2563EB, #1d4ed8)', color: '#fff', fontSize: 26, fontWeight: 700, textAlign: 'center' },
  emailBody: { padding: '24px', fontSize: 15, color: 'var(--pub-text)', lineHeight: 1.6 },
  emailButton: { margin: '0 24px 24px', background: '#2563EB', color: '#fff', padding: '12px 18px', borderRadius: 10, textAlign: 'center', fontWeight: 600 },
  emailFooter: { padding: '14px 24px', fontSize: 11, color: 'var(--pub-text-subtle)', borderTop: '1px solid var(--pub-border)', textAlign: 'center' },
  tagRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  tagPill: { padding: '6px 12px', borderRadius: 999, background: 'var(--pub-accent-soft)', color: '#2563EB', fontSize: 12, fontWeight: 600 },
  statRow: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 },
  statCard: { background: 'var(--pub-card-bg)', borderRadius: 12, padding: 16, border: '1px solid var(--pub-border)' },
  statLabel: { fontSize: 11, color: 'var(--pub-text-subtle)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  statValue: { fontSize: 24, fontWeight: 700, marginTop: 4 },
  footerCTA: { textAlign: 'center', padding: '40px 24px 80px' },
  h2: { fontSize: 32, fontWeight: 700, marginBottom: 8 },
  lead2: { fontSize: 16, color: 'var(--pub-text-muted)', marginBottom: 16 },
};

export default Demo;
