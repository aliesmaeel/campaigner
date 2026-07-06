import React from 'react';
import { Link } from 'react-router-dom';
import {
  SITE_NAME,
  EMAIL_CAMPAIGNS_SEO_TITLE,
  EMAIL_CAMPAIGNS_SEO_DESCRIPTION,
  EMAIL_CAMPAIGNS_SEO_KEYWORDS,
  emailCampaignsJsonLd,
} from '../constants/site';
import PublicHeader from '../components/PublicHeader';
import SeoHead from '../components/SeoHead';
import { useTheme } from '../hooks/useTheme';
import { publicAboutStyles as S } from '../styles/publicPageStyles';

const FEATURES = [
  {
    title: 'Visual email campaign editor',
    body: 'Build responsive emails with drag-and-drop blocks, merge tags, and pro templates — no HTML required.',
  },
  {
    title: 'Reliable campaign delivery',
    body: 'Send every email campaign through Amazon SES with verified sender domains, bounce handling, and unsubscribe links built in.',
  },
  {
    title: 'Open & click analytics',
    body: 'See how each email campaign performs with delivery funnels, per-link click rates, and exportable engagement lists.',
  },
  {
    title: 'Audience targeting',
    body: 'Send campaigns to your full list or tagged segments so every email campaign reaches the right contacts.',
  },
];

const STEPS = [
  'Import opted-in contacts or capture leads from your website forms.',
  'Design your email campaign in the visual editor and preview on any device.',
  'Choose your audience, schedule or send immediately, then track results in real time.',
];

const FAQ = [
  {
    q: 'What is an email campaign?',
    a: 'An email campaign is a coordinated marketing email — or series of emails — sent to a defined audience. Use campaigns for product launches, newsletters, promotions, and lifecycle messages.',
  },
  {
    q: 'How is an email campaign different from a newsletter?',
    a: 'A newsletter is usually recurring content on a fixed schedule. An email campaign can be one-off or recurring — SwiftCampaign supports both, with scheduling, segments, and analytics for each send.',
  },
  {
    q: 'Do I need technical skills to run email campaigns?',
    a: 'No. SwiftCampaign is built for marketers and small business owners. You design emails visually, manage contacts in one place, and send without writing code.',
  },
];

export default function EmailCampaigns() {
  const { isDark } = useTheme();

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={S.page}>
      <SeoHead
        title={EMAIL_CAMPAIGNS_SEO_TITLE}
        path="/email-campaigns"
        description={EMAIL_CAMPAIGNS_SEO_DESCRIPTION}
        keywords={EMAIL_CAMPAIGNS_SEO_KEYWORDS}
        jsonLd={emailCampaignsJsonLd()}
      />
      <PublicHeader />

      <div style={S.container}>
        <span style={S.eyebrow}>Email campaign software</span>
        <h1 style={S.h1}>Create, send, and track email campaigns that grow your business</h1>
        <p style={{ ...S.p, fontSize: 17, marginTop: 16, marginBottom: 8 }}>
          {SITE_NAME} gives you everything you need to run professional email campaigns — from design
          and delivery to open rates, click tracking, and campaign reports.
        </p>

        <section style={S.highlight}>
          <p style={S.highlightText}>
            Whether you are sending your first email campaign or scaling to thousands of contacts,
            SwiftCampaign combines a drag-and-drop editor, AWS SES delivery, and real-time analytics
            in one workspace.
          </p>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>What you get for every email campaign</h2>
          {FEATURES.map((feature) => (
            <div key={feature.title} style={{ marginBottom: 20 }}>
              <h3 style={{ ...S.h2, fontSize: 16, marginBottom: 6 }}>{feature.title}</h3>
              <p style={S.p}>{feature.body}</p>
            </div>
          ))}
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>How to launch an email campaign in three steps</h2>
          <ol style={S.list}>
            {STEPS.map((step) => (
              <li key={step} style={{ marginBottom: 10 }}>{step}</li>
            ))}
          </ol>
        </section>

        <section style={S.section}>
          <h2 style={S.h2}>Email campaign FAQ</h2>
          {FAQ.map((item) => (
            <div key={item.q} style={{ marginBottom: 18 }}>
              <h3 style={{ ...S.h2, fontSize: 16, marginBottom: 6 }}>{item.q}</h3>
              <p style={S.p}>{item.a}</p>
            </div>
          ))}
        </section>

        <div style={S.ctaRow}>
          <Link to="/signup" style={S.btnPrimaryLg}>Start your free trial</Link>
          <Link to="/demo" style={S.btnGhost}>See live demo</Link>
          <Link to="/" style={S.linkBtn}>Back to homepage →</Link>
        </div>
      </div>
    </div>
  );
}
