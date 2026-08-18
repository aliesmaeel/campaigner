import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import {
  SITE_NAME,
  SITE_URL,
  WHO_WE_ARE,
  HOMEPAGE_ABOUT_TEASER,
  homepageJsonLd,
} from '../constants/site';
import PublicHeader from '../components/PublicHeader';
import DesignShowcase from '../components/DesignShowcase';
import SeoHead from '../components/SeoHead';
import ContactUsModal from '../components/ContactUsModal';
import { useTheme } from '../hooks/useTheme';

/** Optional marketing screenshots — drop PNGs in frontend/public/marketing/ */
const MARKETING_SHOTS = {
  assistant: '/marketing/workspace-assistant.png',
  customDomain: '/marketing/custom-domain.png',
};

function MarketingShot({ src, alt, fallback, style }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return fallback;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{
        display: 'block',
        width: '100%',
        height: 'auto',
        ...style,
      }}
    />
  );
}

const Homepage = () => {
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [billingInterval, setBillingInterval] = useState('month');
  const [contactOpen, setContactOpen] = useState(false);
  const token = localStorage.getItem('token');
  const { isDark } = useTheme();

  useEffect(() => {
    axios.get(`${API}/plans`).then((r) => setPlans(r.data)).catch(() => setPlans([]));
  }, []);

  const displayPlans = plans.length ? plans : fallbackPlans;

  const displayPriceCents = (plan, interval) => {
    if (!plan) return 0;
    if (interval === 'year' && plan.annual_price_cents) return plan.annual_price_cents;
    return plan.price_cents ?? (plan.price ? plan.price * 100 : 0);
  };

  const annualSavings = (plan) => {
    if (!plan?.annual_price_cents || !plan.price_cents) return null;
    return Math.round(100 * (1 - plan.annual_price_cents / (plan.price_cents * 12)));
  };

  const maxAnnualSavings = Math.max(...displayPlans.map((p) => annualSavings(p) || 0));

  const paygRateSummary = (() => {
    const rates = displayPlans
      .filter((p) => (p.price_cents ?? 0) > 0 && p.overage_unit_price_cents != null)
      .map((p) => formatOverageRate(p))
      .filter(Boolean);
    if (!rates.length) return null;
    const unique = [...new Set(rates)];
    return unique.length === 1 ? unique[0] : null;
  })();

  const choosePlan = (plan) => {
    if (plan?.slug) localStorage.setItem('pending_plan', plan.slug);
    localStorage.setItem('pending_billing_interval', billingInterval);
    if (token) navigate('/billing/plans');
    else navigate(`/signup?plan=${encodeURIComponent(plan.slug || '')}`);
  };

  return (
    <div className={`public-shell${isDark ? ' theme-dark' : ''}`} style={styles.page}>
      <SeoHead path="/" jsonLd={homepageJsonLd()} />
      <style>{globalCss}</style>

      <PublicHeader />

      <section style={styles.hero}>
        <div style={styles.heroInner}>
          <span style={styles.eyebrow}>Email marketing, reimagined</span>
          <h1 style={styles.h1}>Send beautiful email campaigns your audience actually opens.</h1>
          <p style={styles.lead}>
            Build, schedule, and track email campaigns in one workspace. See who opens your emails,
            which links they click, and how each campaign performs — with AWS SES delivery and a
            drag-and-drop editor your team will love.
          </p>
          <div style={styles.ctaRow}>
            <Link to="/signup" style={styles.btnPrimaryLg}>Start your free trial</Link>
            <Link to="/demo" style={styles.btnGhostLg}>See live demo →</Link>
          </div>
          <div style={styles.heroPreview} className="hero-preview">
            <div style={styles.previewBar} className="hero-preview-bar">
              <span style={{ ...styles.dot, background: '#ef4444' }} />
              <span style={{ ...styles.dot, background: '#f59e0b' }} />
              <span style={{ ...styles.dot, background: '#10b981' }} />
              <span style={styles.previewUrl} className="hero-preview-url">{SITE_URL.replace(/^https?:\/\//, '')}/workspaces/acme/reports</span>
            </div>
            <div style={styles.previewBody} className="hero-preview-body">
              <div style={styles.previewSidebar} className="hero-preview-sidebar">
                {['Dashboard','Contacts','Campaigns','Reports','Templates','Members'].map(i =>
                  <div key={i} style={{ ...styles.sidebarItem, ...(i === 'Reports' ? styles.sidebarItemActive : {}) }}>{i}</div>
                )}
              </div>
              <div style={styles.previewMain} className="hero-preview-main">
                <div style={styles.previewReportHeader} className="hero-preview-report-header">
                  <div>
                    <div style={styles.previewReportTitle}>Engagement report</div>
                    <div style={styles.previewReportSub}>Summer product launch</div>
                  </div>
                  <span style={styles.previewReportBadge}>Live tracking</span>
                </div>
                <div style={styles.statRow} className="hero-stat-row">
                  {[
                    { l: 'Delivered', v: '4,820', c: '#22c55e' },
                    { l: 'Open rate', v: '38.4%', c: '#3b82f6' },
                    { l: 'Click rate', v: '9.2%', c: '#8b5cf6' },
                    { l: 'Unsubscribes', v: '12', c: '#fb923c' },
                  ].map(s => (
                    <div key={s.l} style={styles.statCard} className="hero-stat-card">
                      <div style={styles.statLabel}>{s.l}</div>
                      <div style={{ ...styles.statValue, color: s.c }} className="hero-stat-value">{s.v}</div>
                    </div>
                  ))}
                </div>
                <div style={styles.chartCard} className="hero-chart-card">
                  <div style={styles.chartTitle}>Engagement funnel</div>
                  <div style={styles.funnelPreview}>
                    {[
                      { l: 'Delivered', v: 96, pct: '96%', c: '#22c55e' },
                      { l: 'Opened', v: 38, pct: '38%', c: '#3b82f6' },
                      { l: 'Clicked', v: 9, pct: '9%', c: '#8b5cf6' },
                    ].map((bar) => (
                      <div key={bar.l} style={styles.funnelCol}>
                        <div style={{ ...styles.funnelPct, color: bar.c }}>{bar.pct}</div>
                        <div style={styles.funnelBarTrack}>
                          <div style={{ ...styles.funnelBarFill, height: `${bar.v}%`, background: bar.c }} />
                        </div>
                        <div style={styles.funnelLabel}>{bar.l}</div>
                      </div>
                    ))}
                  </div>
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
          <p style={styles.aboutBody}>{HOMEPAGE_ABOUT_TEASER}</p>
          <Link to="/about" style={styles.aboutLink}>Read more about {SITE_NAME} →</Link>
        </div>
      </section>

      <section id="features" style={styles.section}>
        <h2 style={styles.h2}>Everything you need to scale your email program</h2>
        <div style={styles.featureGrid}>
          {[
            { t: 'Drag-and-drop editor', d: 'Build responsive MJML emails with merge tags, pro templates, and reusable layouts.', i: '✏️' },
            { t: 'AWS SES delivery', d: 'Industry-grade deliverability with per-workspace sender identities, domain verification, and sender-health checks for SPF, DKIM, and DMARC.', i: '✉️' },
            { t: 'Open & click tracking', d: 'Automatically record who opens your emails and which links they click — powered by SES engagement events.', i: '👁️' },
            { t: 'Campaign reports', d: 'Dedicated reports page with delivery funnels, per-link click rates, and audience breakdown charts.', i: '📊' },
            { t: 'A/B testing', d: 'Split-test subject lines or send times, then compare open rates by variant in the campaign report.', i: '⚗️', isNew: true },
            { t: 'Send-time optimization', d: 'Send each contact when they usually open — within a 24-hour window — so campaigns land at peak engagement, not just a fixed clock time.', i: '⏱️', isNew: true },
            { t: 'Send test emails', d: 'Preview any template or campaign in real inboxes before you go live, then review opens, clicks, and link performance on the test send.', i: '🧪', isNew: true },
            { t: 'Smart segments', d: 'Build audiences from tags and behavior — opened but didn’t click, never engaged, subscribed recently — with AND/OR rules for every campaign.', i: '🎯', isNew: true },
            { t: 'Contact import & list tools', d: 'Import CSV or Excel lists (up to 75k rows), divide contacts into tagged groups, run bulk tag/status updates, and export your list when you need it.', i: '📋', isNew: true },
            { t: 'Export engagement data', d: 'Download CSV lists of contacts who opened, clicked, unsubscribed, or reported spam.', i: '📥' },
            { t: 'Website form integration', d: 'Connect any website form with one embed snippet. Submissions flow straight into your contacts with smart field mapping, rate limiting, and GDPR consent tracking.', i: '🔗', isNew: true },
            { t: 'Landing page builder', d: 'Host a branded signup page on a SwiftCampaign subdomain or your own custom domain — headline, image, form, and thank-you. Leads land in your list instantly.', i: '🌐', isNew: true },
            { t: 'Custom page domains', d: 'Point pages.yourbrand.com (or any domain) at SwiftCampaign with DNS + SSL. Publish on a subdomain first, then go live on your own hostname when ready.', i: '🔐', isNew: true },
            { t: 'Workspace assistant', d: 'Ask in plain English: plan & next payment, how to create a campaign, list campaigns, top openers, most-clicked links, create contacts, and more — right inside your workspace.', i: '💬', isNew: true },
            { t: 'Zapier, Make & webhooks', d: 'Push contacts from Shopify, WooCommerce, and other apps via Zapier, Make, n8n, or raw webhooks — create or update by email with tags and automation.', i: '⚡', isNew: true },
            { t: 'Automated email cycles', d: 'Trigger a welcome email and a full drip sequence the moment someone submits your form — with tags, custom delays, and your own templates.', i: '🔄', isNew: true },
            { t: 'Behavior workflows', d: 'Automate beyond form drips: when a tag is added or someone opens/clicks a campaign, wait, branch on conditions, then send email or update tags.', i: '🔀', isNew: true },
            { t: 'Privacy & GDPR tools', d: 'Manage retention policies, consent records, DSARs, compliance scores, and an audit log from one privacy console — not just a checkbox on forms.', i: '🛡️', isNew: true },
            { t: 'Scheduled newsletters', d: 'Set up recurring newsletters that send themselves every week or month — pick the day, time, and timezone once, then let them run on autopilot.', i: '🗞️', isNew: true },
            { t: 'RSS-to-email digests', d: 'Point a newsletter at your blog feed. New posts become a digest email on your schedule — with field mapping for custom XML tags, and skips when nothing is new.', i: '📡', isNew: true },
            { t: 'Pay-as-you-go overage', d: 'On paid plans, optionally keep sending past your monthly email quota. Extra emails are billed per send, with a spend cap you control — contacts and workspaces stay plan-capped.', i: '📈', isNew: true },
          ].map(f => (
            <div key={f.t} style={{ ...styles.featureCard, ...(f.isNew ? styles.featureCardNew : {}) }}>
              <div style={styles.featureIconRow}>
                <div style={styles.featureIcon}>{f.i}</div>
                {f.isNew && <span style={styles.newBadge}>New</span>}
              </div>
              <h3 style={styles.featureTitle}>{f.t}</h3>
              <p style={styles.featureDesc}>{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="tracking" style={styles.trackingSection}>
        <div style={styles.trackingInner} className="tracking-inner">
          <div style={styles.trackingCopy}>
            <span style={styles.trackingEyebrow}>Engagement insights</span>
            <h2 style={styles.trackingH2}>Know exactly how your audience responds</h2>
            <p style={styles.trackingLead}>
              Stop guessing after you hit send. SwiftCampaign tracks opens and link clicks for every
              campaign, then turns that data into clear reports you can act on.
            </p>
            <ul style={styles.trackingList}>
              {[
                { t: 'Opens & clicks tracked automatically', d: 'SES records when recipients open your email or click any link — no extra pixels to paste in.' },
                { t: 'Per-link performance', d: 'See click rates for every URL in your template, so you know which buttons and offers work.' },
                { t: 'Delivery funnel at a glance', d: 'Delivered → opened → clicked, with percentages and charts on a dedicated Reports page.' },
                { t: 'Subject and send-time A/B tests', d: 'Split your audience across two subjects or send times, then see which variant leads on open rate.' },
                { t: 'Export who engaged', d: 'Download CSV files of contacts who opened, clicked, unsubscribed, or marked your email as spam.' },
              ].map((item) => (
                <li key={item.t} style={styles.trackingListItem}>
                  <span style={styles.trackingCheck}>✓</span>
                  <div>
                    <div style={styles.trackingItemTitle}>{item.t}</div>
                    <div style={styles.trackingItemDesc}>{item.d}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div style={styles.trackingPreview}>
            <div style={styles.trackingPreviewCard}>
              <div style={styles.trackingPreviewTitle}>Link performance</div>
              {[
                { url: 'yourbrand.com/shop', rate: 6.8 },
                { url: 'yourbrand.com/blog/new', rate: 3.1 },
                { url: 'Unsubscribe', rate: 0.2 },
              ].map((link) => (
                <div key={link.url} style={styles.linkRow}>
                  <div style={styles.linkRowTop}>
                    <span style={styles.linkUrl}>{link.url}</span>
                    <span style={styles.linkRate}>{link.rate}%</span>
                  </div>
                  <div style={styles.linkBarTrack}>
                    <div style={{ ...styles.linkBarFill, width: `${Math.min(100, link.rate * 10)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div style={styles.trackingPreviewCard}>
              <div style={styles.trackingPreviewTitle}>Audience breakdown</div>
              <div style={styles.audienceBars}>
                {[
                  { l: 'Delivered, no open', v: 62, c: '#94a3b8' },
                  { l: 'Opened, no click', v: 29, c: '#3b82f6' },
                  { l: 'Clicked a link', v: 9, c: '#8b5cf6' },
                ].map((row) => (
                  <div key={row.l} style={styles.audienceRow}>
                    <div style={styles.audienceRowLabel}>{row.l}</div>
                    <div style={styles.audienceBarTrack}>
                      <div style={{ ...styles.audienceBarFill, width: `${row.v}%`, background: row.c }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div style={styles.trackingPreviewFooter}>
              <span>📈 Reports</span>
              <span>·</span>
              <span>Per-campaign analytics</span>
              <span>·</span>
              <span>CSV export</span>
            </div>
          </div>
        </div>
      </section>

      <section id="assistant" style={styles.assistantSection}>
        <div style={styles.assistantInner} className="tracking-inner">
          <div style={styles.trackingCopy}>
            <span style={styles.assistantEyebrow}>New · Workspace assistant</span>
            <h2 style={styles.trackingH2}>Ask your workspace — get answers and actions</h2>
            <p style={styles.trackingLead}>
              A chat assistant built into SwiftCampaign. Ask about billing, campaign reports,
              how-tos, and contacts — or have it create a contact in the right workspace for you.
            </p>
            <ul style={styles.trackingList}>
              {[
                { t: 'Billing at a glance', d: '“What is my current plan?” and “When is my next payment?” with amount, renewal date, and credit when available.' },
                { t: 'Reports in plain English', d: 'Top openers, most-clicked links, last campaigns, engagement summaries, and CSV exports — without digging through menus.' },
                { t: 'Guided how-tos', d: 'Step-by-step help for creating campaigns, importing contacts, tags, email setup, and more — with deep links into the app.' },
                { t: 'Create contacts (with workspace choice)', d: 'Tell it the email and name; it asks which workspace when you have more than one, then saves the contact there.' },
              ].map((item) => (
                <li key={item.t} style={styles.trackingListItem}>
                  <span style={styles.trackingCheck}>✓</span>
                  <div>
                    <div style={styles.trackingItemTitle}>{item.t}</div>
                    <div style={styles.trackingItemDesc}>{item.d}</div>
                  </div>
                </li>
              ))}
            </ul>
            <Link to="/demo" style={{ ...styles.btnPrimaryLg, display: 'inline-block', marginTop: 28 }}>
              Try the live demo →
            </Link>
          </div>

          <div style={styles.assistantShotWrap}>
            <MarketingShot
              src={MARKETING_SHOTS.assistant}
              alt="Workspace assistant chat answering plan, campaigns, and report questions"
              style={{ borderRadius: 16, border: '1px solid var(--pub-border-md)', boxShadow: '0 18px 50px rgba(15, 23, 42, 0.12)' }}
              fallback={(
                <div style={styles.shotFrame} className="assistant-shot-fallback">
                  <div style={styles.shotBar}>
                    <span style={{ ...styles.dot, background: '#ef4444' }} />
                    <span style={{ ...styles.dot, background: '#f59e0b' }} />
                    <span style={{ ...styles.dot, background: '#10b981' }} />
                    <span style={styles.shotUrl}>Workspace assistant</span>
                  </div>
                  <div style={styles.assistantChatBody}>
                    <div style={styles.assistantBubbleUser}>What is my current plan?</div>
                    <div style={styles.assistantBubbleBot}>
                      You&apos;re on Growth ($29 / month). Next renewal: Mon, Sep 1, 2026.
                      <div style={styles.assistantChipRow}>
                        <span style={styles.assistantChip}>Subscription</span>
                        <span style={styles.assistantChip}>Plans</span>
                      </div>
                    </div>
                    <div style={styles.assistantBubbleUser}>Most clickable link in campaign number 1</div>
                    <div style={styles.assistantBubbleBot}>
                      Most clicked link in “april (Non-openers relaunch)”:
                      <br />
                      yourbrand.com/shop — 48 unique clicks
                    </div>
                    <div style={styles.assistantInputRow}>
                      <span style={styles.assistantInputPlaceholder}>Ask a question…</span>
                      <span style={styles.assistantSend}>↑</span>
                    </div>
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      </section>

      <section id="forms" style={styles.formsSection}>
        <div style={styles.formsInner} className="tracking-inner">
          <div style={styles.formsPreview}>
            <div style={styles.flowCard}>
              <div style={styles.flowStepTop}>
                <span style={styles.flowBadge}>1</span>
                <div>
                  <div style={styles.flowStepTitle}>Visitor submits your form</div>
                  <div style={styles.flowStepDesc}>One embed snippet on any site or landing page.</div>
                </div>
              </div>
              <div style={styles.flowFormMock}>
                <div style={styles.flowField}>jane@acme.com</div>
                <div style={styles.flowField}>Jane Doe</div>
                <div style={styles.flowSubmitBtn}>Subscribe</div>
              </div>
            </div>
            <div style={styles.flowConnector}>↓</div>
            <div style={styles.flowCard}>
              <div style={styles.flowStepTop}>
                <span style={styles.flowBadge}>2</span>
                <div>
                  <div style={styles.flowStepTitle}>Contact created &amp; tagged</div>
                  <div style={styles.flowStepDesc}>Smart field mapping + GDPR consent stored.</div>
                </div>
              </div>
              <div style={styles.flowTags}>
                <span style={styles.flowTag}>newsletter</span>
                <span style={styles.flowTag}>website-lead</span>
                <span style={{ ...styles.flowTag, ...styles.flowTagConsent }}>✓ consent</span>
              </div>
            </div>
            <div style={styles.flowConnector}>↓</div>
            <div style={styles.flowCard}>
              <div style={styles.flowStepTop}>
                <span style={styles.flowBadge}>3</span>
                <div>
                  <div style={styles.flowStepTitle}>Email cycle runs automatically</div>
                  <div style={styles.flowStepDesc}>Welcome now, follow-ups on your schedule.</div>
                </div>
              </div>
              <div style={styles.cycleList}>
                {[
                  { d: 'Day 0', t: 'Welcome email', c: '#2563EB' },
                  { d: 'Day 2', t: 'Getting started tips', c: '#8b5cf6' },
                  { d: 'Day 5', t: 'Special offer', c: '#16a34a' },
                ].map((s) => (
                  <div key={s.d} style={styles.cycleRow}>
                    <span style={{ ...styles.cycleDay, color: s.c }}>{s.d}</span>
                    <span style={styles.cycleDot} />
                    <span style={styles.cycleStepTitle}>{s.t}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={styles.trackingCopy}>
            <span style={styles.formsEyebrow}>New · Forms &amp; automation</span>
            <h2 style={styles.trackingH2}>Turn website visitors into nurtured contacts — automatically</h2>
            <p style={styles.trackingLead}>
              Connect any website form to SwiftCampaign and let new leads flow straight into your audience.
              Every submission can kick off an automated email cycle, so the right message goes out
              without you lifting a finger.
            </p>
            <ul style={styles.trackingList}>
              {[
                { t: 'Embed on any form in minutes', d: 'Drop in one snippet — no plugins. Works with custom HTML, popular builders, and landing pages.' },
                { t: 'Smart field mapping & consent', d: 'Names, emails, and phone numbers are normalized automatically, with GDPR consent and audit trails captured per submission.' },
                { t: 'Automated email cycles', d: 'Send an instant welcome, then a drip sequence with custom delays — using your own templates, from name, and reply-to.' },
                { t: 'Spam-safe by default', d: 'Built-in rate limiting at the API key, IP, and email level keeps bots and abuse out of your lists.' },
              ].map((item) => (
                <li key={item.t} style={styles.trackingListItem}>
                  <span style={styles.trackingCheck}>✓</span>
                  <div>
                    <div style={styles.trackingItemTitle}>{item.t}</div>
                    <div style={styles.trackingItemDesc}>{item.d}</div>
                  </div>
                </li>
              ))}
            </ul>
            <Link to="/signup" style={{ ...styles.btnPrimaryLg, display: 'inline-block', marginTop: 28 }}>
              Start capturing leads →
            </Link>
          </div>
        </div>
      </section>

      <section id="landing-pages" style={styles.landingSection}>
        <div style={styles.landingInner} className="tracking-inner">
          <div style={styles.trackingCopy}>
            <span style={styles.landingEyebrow}>New · Landing pages &amp; custom domains</span>
            <h2 style={styles.trackingH2}>Grow your list on your subdomain — or your own domain</h2>
            <p style={styles.trackingLead}>
              Publish a hosted signup page with hero, copy, image, and form in minutes. Start on a
              SwiftCampaign subdomain, then connect a custom domain with DNS and automatic SSL when
              you&apos;re ready. Every submit becomes a contact, with tags, GDPR consent, and optional drip automation.
            </p>
            <ul style={styles.trackingList}>
              {[
                { t: 'Simple block editor', d: 'Stack hero, text, image, form, and button blocks. Live preview as you design — then publish when ready.' },
                { t: 'SwiftCampaign subdomain', d: 'Share yourbrand.pages.swiftcampaign.net/join while you set up branding and ads.' },
                { t: 'Custom domain + SSL', d: 'Point pages.yourbrand.com (or any hostname) with a CNAME, verify DNS, and we provision HTTPS. Subdomain stays live until custom is Active.' },
                { t: 'Form → list in one step', d: 'Collect email, name, phone, company, and notes. Apply tags and honor GDPR consent on submit.' },
                { t: 'Thank-you that converts', d: 'Show a confirmation message or redirect after signup — then nurture with your existing automation.' },
              ].map((item) => (
                <li key={item.t} style={styles.trackingListItem}>
                  <span style={styles.trackingCheck}>✓</span>
                  <div>
                    <div style={styles.trackingItemTitle}>{item.t}</div>
                    <div style={styles.trackingItemDesc}>{item.d}</div>
                  </div>
                </li>
              ))}
            </ul>
            <Link to="/signup" style={{ ...styles.btnPrimaryLg, display: 'inline-block', marginTop: 28 }}>
              Build your first page →
            </Link>
          </div>

          <div style={styles.landingShots} className="landing-shots">
            <MarketingShot
              src={MARKETING_SHOTS.customDomain}
              alt="Custom domain setup for SwiftCampaign landing pages with DNS and SSL"
              style={{ borderRadius: 16, border: '1px solid var(--pub-border-md)', boxShadow: '0 18px 50px rgba(15, 23, 42, 0.12)' }}
              fallback={(
                <>
                  <div style={styles.shotFrame} className="landing-shot landing-shot--editor">
                    <div style={styles.shotBar}>
                      <span style={{ ...styles.dot, background: '#ef4444' }} />
                      <span style={{ ...styles.dot, background: '#f59e0b' }} />
                      <span style={{ ...styles.dot, background: '#10b981' }} />
                      <span style={styles.shotUrl}>app · Pages · Hosting</span>
                    </div>
                    <div style={styles.domainMockBody}>
                      <div style={styles.domainMockTitle}>Custom domain</div>
                      <div style={styles.domainMockField}>pages.yourbrand.com</div>
                      <div style={styles.domainMockRow}>
                        <span style={styles.domainMockLabel}>CNAME</span>
                        <span style={styles.domainMockValue}>yourbrand.pages.swiftcampaign.net</span>
                      </div>
                      <div style={styles.domainMockStatus}>
                        <span style={styles.domainStatusDot} />
                        SSL active · Serving live traffic
                      </div>
                    </div>
                  </div>

                  <div style={{ ...styles.shotFrame, ...styles.shotLiveOffset }} className="landing-shot landing-shot--live">
                    <div style={styles.shotBar}>
                      <span style={{ ...styles.dot, background: '#ef4444' }} />
                      <span style={{ ...styles.dot, background: '#f59e0b' }} />
                      <span style={{ ...styles.dot, background: '#10b981' }} />
                      <span style={styles.shotUrl}>pages.yourbrand.com/join</span>
                    </div>
                    <div style={styles.shotLiveBody}>
                      <div style={styles.shotLiveEyebrow}>Published · Custom domain</div>
                      <h3 style={styles.shotLiveTitle}>Join our newsletter</h3>
                      <p style={styles.shotLiveLead}>Get practical tips in your inbox. Unsubscribe anytime.</p>
                      <div style={styles.shotLiveForm}>
                        <div style={styles.shotField}>Email</div>
                        <div style={styles.shotField}>First name</div>
                        <div style={{ ...styles.shotBtn, background: '#0f6b5c' }}>Subscribe</div>
                      </div>
                      <div style={styles.shotLiveFoot}>Hosted on your domain · SwiftCampaign</div>
                    </div>
                  </div>
                </>
              )}
            />
          </div>
        </div>
      </section>

      <section id="newsletters" style={styles.newsletterSection}>
        <div style={styles.newsletterInner} className="tracking-inner">
          <div style={styles.trackingCopy}>
            <span style={styles.newsletterEyebrow}>New · Recurring newsletters</span>
            <h2 style={styles.trackingH2}>Schedule a newsletter once — it sends itself, forever</h2>
            <p style={styles.trackingLead}>
              Design your email or connect an RSS feed, choose how often it goes out, and SwiftCampaign
              takes it from there. Whether it&apos;s a weekly blog digest or a monthly update, your
              audience hears from you on time — automatically, in their timezone.
            </p>
            <ul style={styles.trackingList}>
              {[
                { t: 'Weekly or monthly cadence', d: 'Pick a day of the week or day of the month and the exact send time — set it once and forget it.' },
                { t: 'RSS-to-email digests', d: 'Paste your blog feed URL. New posts become a digest on schedule (up to 10). Remap custom tags like title_en, and skip weeks when nothing is new.' },
                { t: 'Timezone-aware delivery', d: 'Newsletters go out at the right local time, so your 9am send really lands at 9am.' },
                { t: 'Pause, resume, or send now', d: 'Stay in control. Pause a schedule, resume it later, or fire off an instant send between cycles.' },
                { t: 'Targeted audiences', d: 'Send to everyone or to specific tagged segments — each newsletter reaches exactly the right contacts.' },
              ].map((item) => (
                <li key={item.t} style={styles.trackingListItem}>
                  <span style={styles.trackingCheck}>✓</span>
                  <div>
                    <div style={styles.trackingItemTitle}>{item.t}</div>
                    <div style={styles.trackingItemDesc}>{item.d}</div>
                  </div>
                </li>
              ))}
            </ul>
            <Link to="/signup" style={{ ...styles.btnPrimaryLg, display: 'inline-block', marginTop: 28 }}>
              Schedule your first newsletter →
            </Link>
          </div>
          <div style={styles.newsletterPreview}>
            <div style={styles.nlCard}>
              <div style={styles.nlCardHeader}>
                <div>
                  <div style={styles.nlCardTitleRow}>
                    <div style={styles.nlCardTitle}>Weekly Digest</div>
                    <span style={styles.nlRssBadge}>RSS</span>
                  </div>
                  <div style={styles.nlCardSubject}>Your weekly roundup</div>
                </div>
                <span style={styles.nlActiveBadge}>● Active</span>
              </div>
              <div style={styles.nlMetaRow}>
                <div style={styles.nlMetaCell}>
                  <div style={styles.nlMetaLabel}>Schedule</div>
                  <div style={styles.nlMetaValue}>Weekly · Mon · 09:00</div>
                </div>
                <div style={styles.nlMetaCell}>
                  <div style={styles.nlMetaLabel}>Feed</div>
                  <div style={styles.nlMetaValue}>yoursite.com/feed.xml</div>
                </div>
              </div>
              <div style={styles.nlMetaRow}>
                <div style={styles.nlMetaCell}>
                  <div style={styles.nlMetaLabel}>Audience</div>
                  <div style={styles.nlMetaValue}>All contacts</div>
                </div>
                <div style={styles.nlMetaCell}>
                  <div style={styles.nlMetaLabel}>Next run</div>
                  <div style={styles.nlMetaValue}>Mon, 9:00 AM</div>
                </div>
              </div>
            </div>
            <div style={styles.nlScheduleCard}>
              <div style={styles.trackingPreviewTitle}>This week&apos;s digest</div>
              {[
                { title: 'How we cut email costs with SES', meta: 'New · today' },
                { title: 'Designing newsletters people open', meta: 'New · yesterday' },
                { title: 'From tags to behavioral segments', meta: 'New · Mon' },
              ].map((row) => (
                <div key={row.title} style={styles.nlSendRow}>
                  <span style={styles.nlSendDot} />
                  <div style={styles.nlSendInfo}>
                    <span style={styles.nlSendDate}>{row.title}</span>
                    <span style={styles.nlSendLabel}>{row.meta}</span>
                  </div>
                  <span style={styles.nlSendStatus}>In digest</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <DesignShowcase />

      <section id="pricing" style={styles.section}>
        <h2 style={styles.h2}>Simple, transparent pricing</h2>
        <p style={styles.lead2}>
          Start free. Upgrade when you grow. Paid plans can enable pay-as-you-go if you need more emails.
        </p>
        <div style={styles.billingToggle}>
          {['month', 'year'].map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => setBillingInterval(iv)}
              style={{
                ...styles.billingToggleBtn,
                ...(billingInterval === iv ? styles.billingToggleBtnActive : {}),
              }}
            >
              {iv === 'month' ? 'Monthly' : 'Annual'}
              {iv === 'year' && maxAnnualSavings > 0 && (
                <span style={styles.billingToggleSave}>Save up to {maxAnnualSavings}%</span>
              )}
            </button>
          ))}
        </div>
        <div style={styles.pricingGrid}>
          {displayPlans.map((p) => {
            const featured = p.is_featured || p.featured;
            const priceCents = displayPriceCents(p, billingInterval);
            const period = billingInterval === 'year' && p.annual_price_cents ? 'year' : 'month';
            const savings = billingInterval === 'year' ? annualSavings(p) : null;
            const isPaid = (p.price_cents ?? 0) > 0;
            const overageLabel = formatOverageRate(p);
            return (
            <div key={p.id || p.slug} style={{ ...styles.priceCard, ...(featured ? styles.priceCardFeatured : {}) }}>
              {featured && <div style={styles.featuredTag}>Most popular</div>}
              <h3 style={styles.priceName}>{p.name}</h3>
              <div style={styles.priceAmount}>
                <span style={styles.priceCurrency}>{currencySymbol(p.currency)}</span>
                <span style={styles.priceNumber}>{(priceCents / 100).toFixed(priceCents % 100 === 0 ? 0 : 2)}</span>
                <span style={styles.pricePeriod}>/{period}</span>
              </div>
              {savings != null && (
                <div style={styles.priceSavings}>Save {savings}% vs monthly</div>
              )}
              <p style={styles.priceDesc}>{p.description}</p>
              <ul style={styles.priceList}>
                {(p.features || []).map((f, idx) => <li key={idx} style={styles.priceListItem}>✓ {f}</li>)}
                {p.contacts_limit ? <li style={styles.priceListItem}>✓ {Number(p.contacts_limit).toLocaleString()} contacts</li> : null}
                {p.emails_per_month_limit ? <li style={styles.priceListItem}>✓ {Number(p.emails_per_month_limit).toLocaleString()} emails / month</li> : null}
                {isPaid && (
                  <li style={styles.priceListItem}>
                    ✓ Optional PAYG overage{overageLabel ? ` · ${overageLabel}/email` : ''}
                  </li>
                )}
              </ul>
              <button onClick={() => choosePlan(p)} style={{ ...styles.btnPrimary, width: '100%', textAlign: 'center', border: 'none', cursor: 'pointer' }}>
                Get started
              </button>
            </div>
            );
          })}
        </div>
        <div style={styles.paygNote}>
          <div style={styles.paygNoteEyebrow}>Pay-as-you-go</div>
          <h3 style={styles.paygNoteTitle}>Send past your included quota without upgrading contacts</h3>
          <p style={styles.paygNoteBody}>
            On any paid plan, enable PAYG from Billing when you need extra emails. Overage is billed per send
            {paygRateSummary ? ` at ${paygRateSummary}/email` : ''}, capped at 2× your monthly plan price
            (or a lower spend cap you set). Contact and workspace limits stay hard-capped.
          </p>
        </div>
      </section>

      <section style={{ ...styles.section, ...styles.ctaSection }}>
        <h2 style={{ ...styles.h2, color: '#fff' }}>Ready to send your first campaign?</h2>
        <p style={{ ...styles.lead2, color: 'rgba(255,255,255,0.85)' }}>Free 14-day trial. No credit card required.</p>
        <Link to="/signup" style={styles.btnWhiteLg}>Create your free account</Link>
      </section>

      <footer style={styles.footer}>
        <div>© {new Date().getFullYear()} SwiftCampaign. Crafted with care.</div>
        <div style={styles.footerLinks}>
          <Link to="/email-campaigns" style={styles.footerLink}>Email campaigns</Link>
          <Link to="/about" style={styles.footerLink}>About</Link>
          <Link to="/demo" style={styles.footerLink}>Demo</Link>
          <Link to="/login" style={styles.footerLink}>Login</Link>
          <Link to="/signup" style={styles.footerLink}>Sign up</Link>
          <Link to="/privacy-policy" style={styles.footerLink}>Privacy</Link>
          <Link to="/refund-policy" style={styles.footerLink}>Refund policy</Link>
          <button type="button" onClick={() => setContactOpen(true)} style={styles.footerButton}>Contact us</button>
        </div>
      </footer>

      <ContactUsModal open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
};

const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const formatOverageRate = (plan) => {
  if (plan?.overage_unit_price_cents == null) return null;
  const sym = currencySymbol(plan.overage_currency || plan.currency);
  const cents = Number(plan.overage_unit_price_cents);
  return `${sym}${(cents / 100).toFixed(2)}`;
};

const fallbackPlans = [
  {
    slug: 'free',
    name: 'Free',
    price_cents: 0,
    currency: 'usd',
    interval: 'month',
    description: 'Try SwiftCampaign with no credit card.',
    contacts_limit: 100,
    emails_per_month_limit: 500,
    workspaces_limit: 1,
    features: ['1 workspace', 'Visual campaign editor', 'Unsubscribe & bounce handling', 'Basic analytics'],
    is_featured: false,
    overage_unit_price_cents: null,
  },
  {
    slug: 'starter',
    name: 'Starter',
    price_cents: 900,
    annual_price_cents: 9180,
    currency: 'usd',
    interval: 'month',
    description: 'For solo creators getting started with email marketing.',
    contacts_limit: 2500,
    emails_per_month_limit: 10000,
    workspaces_limit: 1,
    features: ['Everything in Free', 'Custom sending domain', 'Email templates', 'Contact tags & segments'],
    is_featured: false,
    overage_unit_price_cents: 1,
    overage_currency: 'usd',
  },
  {
    slug: 'growth',
    name: 'Growth',
    price_cents: 2900,
    annual_price_cents: 29580,
    currency: 'usd',
    interval: 'month',
    description: 'For growing teams that need more volume and collaboration.',
    contacts_limit: 10000,
    emails_per_month_limit: 50000,
    workspaces_limit: 3,
    features: ['Everything in Starter', 'Team permissions', 'Multiple workspaces', 'Priority email delivery'],
    is_featured: true,
    overage_unit_price_cents: 1,
    overage_currency: 'usd',
  },
  {
    slug: 'scale',
    name: 'Scale',
    price_cents: 50000,
    annual_price_cents: 510000,
    currency: 'usd',
    interval: 'month',
    description: 'For businesses scaling fast with large lists and high send volume',
    contacts_limit: 75000,
    emails_per_month_limit: 100000,
    workspaces_limit: 5,
    features: ['Everything in Growth', 'Higher send limits', 'Priority support', 'Dedicated onboarding'],
    is_featured: false,
    overage_unit_price_cents: 1,
    overage_currency: 'usd',
  },
];

const globalCss = `
  @media (max-width: 900px) {
    .hero-h1 { font-size: 38px !important; }
    .tracking-inner { grid-template-columns: 1fr !important; }
    .hero-preview-body {
      grid-template-columns: 1fr !important;
      min-height: 0 !important;
    }
    .hero-preview-sidebar { display: none !important; }
    .hero-preview-url {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      flex: 1;
    }
    .hero-preview-bar { min-width: 0; }
    .hero-preview-main { padding: 14px !important; }
    .hero-preview-report-header { flex-wrap: wrap; }
    .hero-stat-row {
      grid-template-columns: repeat(2, 1fr) !important;
      gap: 8px !important;
    }
    .hero-stat-card { padding: 10px !important; min-width: 0; }
    .hero-stat-value { font-size: 18px !important; }
    .hero-chart-card { padding: 12px !important; }
    .landing-shots { min-height: 0 !important; padding-bottom: 0 !important; }
    .landing-shot--live {
      position: relative !important;
      right: auto !important;
      bottom: auto !important;
      width: 100% !important;
      margin-top: 14px;
      transform: none !important;
    }
    .landing-shot-editor-body { grid-template-columns: 1fr !important; }
    .landing-shot-editor-body > :last-child { display: none !important; }
  }
`;

const styles = {
  page: { minHeight: '100vh', background: 'var(--pub-page-bg)' },
  nav: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 56px', position: 'sticky', top: 0, backdropFilter: 'blur(12px)', background: 'var(--pub-header-bg)', zIndex: 30, borderBottom: '1px solid var(--pub-border)' },
  logo: { fontFamily: 'Poppins, sans-serif', fontWeight: 700, fontSize: 22, color: '#2563EB', letterSpacing: -0.5 },
  navLinks: { display: 'flex', alignItems: 'center', gap: 24 },
  navLink: { color: 'var(--pub-text-muted)', fontSize: 14, fontWeight: 500 },
  btnPrimary: { background: '#2563EB', color: '#fff', padding: '10px 18px', borderRadius: 10, fontWeight: 600, fontSize: 14, boxShadow: '0 6px 20px rgba(37,99,235,0.25)' },
  btnPrimaryLg: { background: '#2563EB', color: '#fff', padding: '14px 26px', borderRadius: 12, fontWeight: 600, fontSize: 16, boxShadow: '0 10px 30px rgba(37,99,235,0.35)' },
  btnGhostLg: { color: '#2563EB', padding: '14px 22px', borderRadius: 12, fontWeight: 600, fontSize: 16, border: '1px solid var(--pub-accent-border-md)', background: 'var(--pub-ghost-bg)' },
  btnWhiteLg: { background: '#fff', color: '#2563EB', padding: '14px 28px', borderRadius: 12, fontWeight: 700, fontSize: 16, display: 'inline-block', marginTop: 16 },
  hero: { padding: '80px 24px 60px' },
  heroInner: { maxWidth: 1100, margin: '0 auto', textAlign: 'center' },
  eyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft)', color: '#2563EB', fontWeight: 600, fontSize: 13, letterSpacing: 0.3 },
  h1: { fontSize: 56, lineHeight: 1.08, fontWeight: 700, margin: '20px auto 18px', maxWidth: 880, letterSpacing: -1.2 },
  lead: { fontSize: 18, color: 'var(--pub-text-muted)', maxWidth: 700, margin: '0 auto 36px', lineHeight: 1.6 },
  ctaRow: { display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 56, flexWrap: 'wrap' },
  heroPreview: { background: 'var(--pub-surface)', backdropFilter: 'blur(20px)', border: '1px solid var(--pub-border)', borderRadius: 18, boxShadow: 'var(--pub-shadow-lg)', overflow: 'hidden', textAlign: 'left' },
  previewBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--pub-border)' },
  dot: { width: 10, height: 10, borderRadius: '50%' },
  previewUrl: { marginLeft: 16, fontSize: 12, color: 'var(--pub-text-subtle)', minWidth: 0 },
  previewBody: { display: 'grid', gridTemplateColumns: '180px 1fr', minHeight: 360 },
  previewSidebar: { padding: 16, borderRight: '1px solid var(--pub-border)', background: 'var(--pub-surface-muted)' },
  sidebarItem: { padding: '8px 10px', fontSize: 13, color: 'var(--pub-text-muted)', borderRadius: 8 },
  sidebarItemActive: { background: 'var(--pub-accent-soft)', color: '#2563EB', fontWeight: 600 },
  previewMain: { padding: 20 },
  previewReportHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 16, gap: 12 },
  previewReportTitle: { fontSize: 15, fontWeight: 700, color: 'var(--pub-text)' },
  previewReportSub: { fontSize: 12, color: 'var(--pub-text-subtle)', marginTop: 2 },
  previewReportBadge: { fontSize: 11, fontWeight: 600, color: '#16a34a', background: 'rgba(22,163,74,0.1)', padding: '4px 10px', borderRadius: 999 },
  statRow: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 },
  statCard: { background: 'var(--pub-card-bg)', borderRadius: 12, padding: 14, border: '1px solid var(--pub-border)' },
  statLabel: { fontSize: 11, color: 'var(--pub-text-subtle)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  statValue: { fontSize: 22, fontWeight: 700, marginTop: 4 },
  chartCard: { background: 'var(--pub-card-bg)', borderRadius: 12, padding: 16, border: '1px solid var(--pub-border)' },
  chartTitle: { fontSize: 13, color: 'var(--pub-text-muted)', fontWeight: 600, marginBottom: 12 },
  funnelPreview: { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', gap: 12, height: 140, paddingBottom: 4 },
  funnelCol: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  funnelPct: { fontSize: 16, fontWeight: 700, marginBottom: 8 },
  funnelBarTrack: { width: '100%', maxWidth: 48, flex: 1, display: 'flex', alignItems: 'flex-end', background: 'rgba(148,163,184,0.15)', borderRadius: 8 },
  funnelBarFill: { width: '100%', borderRadius: '8px 8px 4px 4px', minHeight: 8 },
  funnelLabel: { fontSize: 11, fontWeight: 600, color: 'var(--pub-text-faint)', marginTop: 8 },
  trackingSection: { padding: '80px 24px', background: 'linear-gradient(180deg, var(--pub-section-a) 0%, var(--pub-section-b) 100%)' },
  trackingInner: { maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 48, alignItems: 'center' },
  trackingCopy: {},
  trackingEyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft)', color: '#2563EB', fontWeight: 600, fontSize: 12, letterSpacing: 0.3, marginBottom: 16 },
  trackingH2: { fontSize: 34, fontWeight: 700, lineHeight: 1.15, margin: '0 0 16px', letterSpacing: -0.5 },
  trackingLead: { fontSize: 16, color: 'var(--pub-text-muted)', lineHeight: 1.65, margin: '0 0 28px' },
  trackingList: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 20 },
  trackingListItem: { display: 'flex', gap: 14, alignItems: 'flex-start' },
  trackingCheck: { width: 24, height: 24, borderRadius: '50%', background: 'var(--pub-accent-soft-md)', color: '#2563EB', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 },
  trackingItemTitle: { fontSize: 15, fontWeight: 700, color: 'var(--pub-text)', marginBottom: 4 },
  trackingItemDesc: { fontSize: 14, color: 'var(--pub-text-faint)', lineHeight: 1.55 },
  trackingPreview: { display: 'flex', flexDirection: 'column', gap: 14 },
  trackingPreviewCard: { background: 'var(--pub-surface-glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 16, padding: 20, boxShadow: 'var(--pub-shadow-md)' },
  trackingPreviewTitle: { fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--pub-text-subtle)', marginBottom: 14 },
  linkRow: { marginBottom: 14 },
  linkRowTop: { display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  linkUrl: { fontSize: 13, color: 'var(--pub-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  linkRate: { fontSize: 13, fontWeight: 700, color: '#8b5cf6', flexShrink: 0 },
  linkBarTrack: { height: 6, borderRadius: 999, background: 'rgba(139,92,246,0.12)', overflow: 'hidden' },
  linkBarFill: { height: '100%', borderRadius: 999, background: '#8b5cf6' },
  audienceBars: { display: 'flex', flexDirection: 'column', gap: 12 },
  audienceRow: {},
  audienceRowLabel: { fontSize: 12, color: 'var(--pub-text-muted)', marginBottom: 6 },
  audienceBarTrack: { height: 8, borderRadius: 999, background: 'rgba(148,163,184,0.2)', overflow: 'hidden' },
  audienceBarFill: { height: '100%', borderRadius: 999 },
  trackingPreviewFooter: { display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', fontSize: 12, color: 'var(--pub-text-faint)', fontWeight: 500 },
  assistantSection: { padding: '80px 24px', background: 'linear-gradient(180deg, var(--pub-section-a) 0%, rgba(37,99,235,0.06) 45%, var(--pub-section-b) 100%)' },
  assistantInner: { maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 48, alignItems: 'center' },
  assistantEyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft-md)', color: '#2563EB', fontWeight: 700, fontSize: 12, letterSpacing: 0.3, marginBottom: 16 },
  assistantShotWrap: { display: 'flex', flexDirection: 'column', gap: 10 },
  assistantChatBody: { padding: 16, background: 'var(--pub-surface)', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 320 },
  assistantBubbleUser: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    padding: '10px 12px',
    borderRadius: 12,
    background: 'color-mix(in srgb, #2563EB 14%, var(--pub-surface-solid))',
    border: '1px solid var(--pub-border)',
    fontSize: 13,
    lineHeight: 1.45,
    color: 'var(--pub-text)',
  },
  assistantBubbleBot: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    padding: '10px 12px',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--pub-text-muted) 8%, var(--pub-surface-solid))',
    border: '1px solid var(--pub-border)',
    fontSize: 13,
    lineHeight: 1.45,
    color: 'var(--pub-text)',
  },
  assistantChipRow: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  assistantChip: {
    fontSize: 11,
    fontWeight: 600,
    padding: '4px 8px',
    borderRadius: 8,
    border: '1px solid var(--pub-border)',
    background: 'var(--pub-surface-solid)',
    color: 'var(--pub-text-muted)',
  },
  assistantInputRow: {
    marginTop: 4,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 12px',
    borderRadius: 12,
    border: '1px solid var(--pub-border)',
    background: 'var(--pub-surface-solid)',
  },
  assistantInputPlaceholder: { flex: 1, fontSize: 13, color: 'var(--pub-text-subtle)' },
  assistantSend: {
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: '#2563EB',
    color: '#fff',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 14,
    fontWeight: 700,
  },
  domainMockBody: { padding: '20px 18px', background: 'var(--pub-surface)' },
  domainMockTitle: { fontSize: 14, fontWeight: 700, marginBottom: 10, color: 'var(--pub-text)' },
  domainMockField: {
    fontSize: 13,
    fontWeight: 600,
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid var(--pub-border)',
    background: 'var(--pub-surface-solid)',
    color: 'var(--pub-text)',
    marginBottom: 12,
  },
  domainMockRow: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14, fontSize: 12 },
  domainMockLabel: {
    fontWeight: 700,
    fontSize: 10,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--pub-text-subtle)',
    background: 'var(--pub-surface-muted)',
    padding: '4px 8px',
    borderRadius: 6,
  },
  domainMockValue: { color: 'var(--pub-text-muted)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11 },
  domainMockStatus: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, color: '#0f6b5c' },
  domainStatusDot: { width: 8, height: 8, borderRadius: '50%', background: '#16a34a', display: 'inline-block' },
  formsSection: { padding: '80px 24px', background: 'linear-gradient(180deg, var(--pub-section-b) 0%, var(--pub-section-a) 100%)' },
  formsInner: { maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 48, alignItems: 'center' },
  formsEyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft-md)', color: '#2563EB', fontWeight: 700, fontSize: 12, letterSpacing: 0.3, marginBottom: 16 },
  formsPreview: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 },
  landingSection: { padding: '80px 24px', background: 'linear-gradient(165deg, var(--pub-section-a) 0%, rgba(15,107,92,0.07) 42%, var(--pub-section-b) 100%)' },
  landingInner: { maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1.05fr', gap: 48, alignItems: 'center' },
  landingEyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'rgba(15,107,92,0.12)', color: '#0f6b5c', fontWeight: 700, fontSize: 12, letterSpacing: 0.3, marginBottom: 16 },
  landingShots: { position: 'relative', minHeight: 440, paddingBottom: 36 },
  shotFrame: {
    background: 'var(--pub-surface-solid)',
    border: '1px solid var(--pub-border-md)',
    borderRadius: 16,
    overflow: 'hidden',
    boxShadow: '0 18px 50px rgba(15, 23, 42, 0.12)',
  },
  shotBar: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '10px 12px',
    borderBottom: '1px solid var(--pub-border-light)',
    background: 'var(--pub-surface-muted)',
  },
  shotUrl: { marginLeft: 8, fontSize: 11, color: 'var(--pub-text-subtle)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  shotEditorBody: { display: 'grid', gridTemplateColumns: '1.35fr 0.85fr', minHeight: 260 },
  shotCanvas: {
    padding: '22px 18px',
    background: 'linear-gradient(180deg, #f7f4ef 0%, #efe8dc 100%)',
    color: '#1a1a1a',
    textAlign: 'center',
  },
  shotPageHero: { fontSize: 20, fontWeight: 700, marginBottom: 6, fontFamily: 'Georgia, "Times New Roman", serif' },
  shotPageSub: { fontSize: 12, opacity: 0.75, marginBottom: 16 },
  shotField: {
    background: '#fff',
    border: '1px solid rgba(0,0,0,0.12)',
    borderRadius: 8,
    padding: '9px 10px',
    fontSize: 12,
    color: '#64748b',
    textAlign: 'left',
    marginBottom: 8,
  },
  shotConsent: { fontSize: 11, color: '#475569', textAlign: 'left', marginBottom: 10 },
  shotBtn: {
    background: '#2563EB',
    color: '#fff',
    borderRadius: 8,
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 600,
  },
  shotSidebar: {
    padding: 14,
    borderLeft: '1px solid var(--pub-border-light)',
    background: 'var(--pub-surface)',
  },
  shotSideLabel: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--pub-text-subtle)', marginBottom: 8 },
  shotBlockRow: {
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--pub-text-muted)',
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid transparent',
    marginBottom: 6,
  },
  shotBlockActive: {
    color: 'var(--pub-text)',
    border: '1px solid rgba(15,107,92,0.35)',
    background: 'rgba(15,107,92,0.08)',
  },
  shotChip: {
    display: 'inline-block',
    fontSize: 11,
    fontWeight: 600,
    color: '#0f6b5c',
    background: 'rgba(15,107,92,0.1)',
    padding: '5px 10px',
    borderRadius: 999,
    marginRight: 6,
    marginBottom: 6,
  },
  shotLiveBody: {
    padding: '28px 22px 20px',
    background: 'linear-gradient(165deg, #f7f4ef 0%, #e8f2ef 100%)',
    color: '#1a1a1a',
    textAlign: 'center',
  },
  shotLiveEyebrow: {
    display: 'inline-block',
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: '#0f6b5c',
    background: 'rgba(15,107,92,0.12)',
    padding: '4px 10px',
    borderRadius: 999,
    marginBottom: 12,
  },
  shotLiveTitle: { margin: '0 0 8px', fontSize: 22, fontWeight: 700, fontFamily: 'Georgia, "Times New Roman", serif' },
  shotLiveLead: { margin: '0 0 18px', fontSize: 13, opacity: 0.8, lineHeight: 1.45 },
  shotLiveForm: { maxWidth: 240, margin: '0 auto 16px', textAlign: 'left' },
  shotLiveFoot: { fontSize: 10, opacity: 0.45 },
  shotLiveOffset: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: '72%',
    boxShadow: '0 22px 55px rgba(15, 23, 42, 0.18)',
    transform: 'translateY(8px)',
  },
  flowCard: { width: '100%', background: 'var(--pub-surface-solid)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 16, padding: 20, boxShadow: 'var(--pub-shadow-md)' },
  flowStepTop: { display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 14 },
  flowBadge: { width: 26, height: 26, borderRadius: '50%', background: '#2563EB', color: '#fff', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  flowStepTitle: { fontSize: 15, fontWeight: 700, color: 'var(--pub-text)' },
  flowStepDesc: { fontSize: 13, color: 'var(--pub-text-faint)', marginTop: 2 },
  flowFormMock: { display: 'flex', flexDirection: 'column', gap: 8 },
  flowField: { background: 'var(--pub-surface-input)', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: 'var(--pub-text-muted)' },
  flowSubmitBtn: { background: '#2563EB', color: '#fff', borderRadius: 8, padding: '10px 12px', fontSize: 13, fontWeight: 600, textAlign: 'center' },
  flowConnector: { color: 'var(--pub-text-subtle)', fontSize: 20, fontWeight: 700, lineHeight: 1 },
  flowTags: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  flowTag: { background: 'var(--pub-accent-soft)', color: '#2563EB', fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 999 },
  flowTagConsent: { background: 'rgba(22,163,74,0.12)', color: '#16a34a' },
  cycleList: { display: 'flex', flexDirection: 'column', gap: 10 },
  cycleRow: { display: 'flex', alignItems: 'center', gap: 12 },
  cycleDay: { fontSize: 12, fontWeight: 700, width: 44, flexShrink: 0 },
  cycleDot: { width: 8, height: 8, borderRadius: '50%', background: 'var(--pub-dot)', flexShrink: 0 },
  cycleStepTitle: { fontSize: 14, color: 'var(--pub-text-secondary)', fontWeight: 500 },
  newsletterSection: { padding: '80px 24px', background: 'linear-gradient(180deg, var(--pub-section-a) 0%, var(--pub-section-b) 100%)' },
  newsletterInner: { maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 48, alignItems: 'center' },
  newsletterEyebrow: { display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'var(--pub-accent-soft-md)', color: '#2563EB', fontWeight: 700, fontSize: 12, letterSpacing: 0.3, marginBottom: 16 },
  newsletterPreview: { display: 'flex', flexDirection: 'column', gap: 14 },
  nlCard: { background: 'var(--pub-surface-solid)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 16, padding: 22, boxShadow: 'var(--pub-shadow-md)' },
  nlCardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 18 },
  nlCardTitle: { fontSize: 17, fontWeight: 700, color: 'var(--pub-text)' },
  nlCardTitleRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  nlRssBadge: {
    display: 'inline-block',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 0.3,
    color: '#0284c7',
    background: 'rgba(14,165,233,0.12)',
    border: '1px solid rgba(14,165,233,0.35)',
    padding: '3px 8px',
    borderRadius: 999,
  },
  nlCardSubject: { fontSize: 13, color: 'var(--pub-text-subtle)', marginTop: 3 },
  nlActiveBadge: { fontSize: 11, fontWeight: 700, color: '#16a34a', background: 'rgba(22,163,74,0.1)', padding: '5px 11px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0 },
  nlMetaRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 },
  nlMetaCell: { background: 'var(--pub-surface-muted)', borderRadius: 10, padding: '10px 12px' },
  nlMetaLabel: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--pub-text-subtle)', marginBottom: 4 },
  nlMetaValue: { fontSize: 13, fontWeight: 600, color: 'var(--pub-text)' },
  nlScheduleCard: { background: 'var(--pub-surface-solid)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 16, padding: 22, boxShadow: 'var(--pub-shadow-md)' },
  nlSendRow: { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--pub-border-light)' },
  nlSendDot: { width: 9, height: 9, borderRadius: '50%', background: '#2563EB', flexShrink: 0 },
  nlSendInfo: { display: 'flex', flexDirection: 'column', flex: 1 },
  nlSendDate: { fontSize: 14, fontWeight: 600, color: 'var(--pub-text)' },
  nlSendLabel: { fontSize: 12, color: 'var(--pub-text-subtle)', marginTop: 1 },
  nlSendStatus: { fontSize: 11, fontWeight: 600, color: '#2563EB', background: 'var(--pub-accent-soft)', padding: '4px 10px', borderRadius: 999, flexShrink: 0 },
  section: { padding: '80px 24px', maxWidth: 1100, margin: '0 auto' },
  aboutCard: {
    maxWidth: 720,
    margin: '0 auto',
    background: 'var(--pub-surface-strong)',
    backdropFilter: 'blur(12px)',
    border: '1px solid var(--pub-accent-border)',
    borderRadius: 18,
    padding: '32px 36px',
    textAlign: 'center',
  },
  aboutLead: { fontSize: 17, color: 'var(--pub-text)', lineHeight: 1.65, margin: '0 0 16px', fontWeight: 600 },
  aboutBody: { fontSize: 15, color: 'var(--pub-text-muted)', lineHeight: 1.7, margin: '0 0 20px' },
  aboutLink: { color: '#2563EB', fontWeight: 600, fontSize: 14 },
  h2: { fontSize: 36, fontWeight: 700, textAlign: 'center', marginBottom: 16, letterSpacing: -0.5 },
  lead2: { fontSize: 17, color: 'var(--pub-text-muted)', textAlign: 'center', marginBottom: 24 },
  billingToggle: { display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 32, flexWrap: 'wrap' },
  billingToggleBtn: {
    padding: '10px 18px',
    borderRadius: 10,
    border: '1px solid var(--pub-border-md)',
    background: 'var(--pub-surface)',
    color: 'var(--pub-text-muted)',
    fontWeight: 500,
    fontSize: 14,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
  },
  billingToggleBtnActive: {
    border: '2px solid #2563EB',
    background: 'var(--pub-accent-soft)',
    color: '#2563EB',
    fontWeight: 700,
  },
  billingToggleSave: { color: '#16a34a', fontSize: 12, fontWeight: 600 },
  featureGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 },
  featureCard: { background: 'var(--pub-surface)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border)', borderRadius: 16, padding: 28 },
  featureCardNew: { border: '1px solid var(--pub-accent-border-strong)', boxShadow: 'var(--pub-shadow-sm)' },
  featureIconRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  newBadge: { background: '#2563EB', color: '#fff', fontSize: 11, fontWeight: 700, letterSpacing: 0.4, padding: '3px 10px', borderRadius: 999, textTransform: 'uppercase' },
  featureIcon: { fontSize: 32 },
  featureTitle: { fontSize: 18, fontWeight: 700, marginBottom: 8 },
  featureDesc: { fontSize: 14, color: 'var(--pub-text-muted)', lineHeight: 1.6 },
  pricingGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 },
  priceCard: { background: 'var(--pub-surface-strong)', backdropFilter: 'blur(12px)', border: '1px solid var(--pub-border-md)', borderRadius: 18, padding: 28, position: 'relative', display: 'flex', flexDirection: 'column' },
  priceCardFeatured: { border: '2px solid #2563EB', boxShadow: '0 20px 50px rgba(37,99,235,0.18)' },
  featuredTag: { position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)', background: '#2563EB', color: '#fff', padding: '4px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.4 },
  priceName: { fontSize: 18, fontWeight: 700, marginBottom: 8 },
  priceAmount: { display: 'flex', alignItems: 'baseline', gap: 4, marginBottom: 8 },
  priceCurrency: { fontSize: 18, color: 'var(--pub-text-muted)' },
  priceNumber: { fontSize: 40, fontWeight: 700, letterSpacing: -1 },
  pricePeriod: { fontSize: 14, color: 'var(--pub-text-subtle)' },
  priceSavings: { fontSize: 12, color: '#16a34a', fontWeight: 600, marginBottom: 8 },
  priceDesc: { fontSize: 13, color: 'var(--pub-text-muted)', marginBottom: 16 },
  priceList: { listStyle: 'none', padding: 0, margin: '0 0 24px 0', flex: 1 },
  priceListItem: { fontSize: 14, color: 'var(--pub-text)', padding: '6px 0' },
  paygNote: {
    marginTop: 36,
    maxWidth: 720,
    marginInline: 'auto',
    textAlign: 'center',
    background: 'var(--pub-surface-strong)',
    border: '1px solid var(--pub-accent-border)',
    borderRadius: 18,
    padding: '28px 32px',
  },
  paygNoteEyebrow: {
    display: 'inline-block',
    padding: '5px 12px',
    borderRadius: 999,
    background: 'var(--pub-accent-soft)',
    color: '#2563EB',
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: 0.3,
    marginBottom: 12,
  },
  paygNoteTitle: {
    fontSize: 20,
    fontWeight: 700,
    color: 'var(--pub-text)',
    margin: '0 0 10px',
    letterSpacing: -0.3,
  },
  paygNoteBody: {
    fontSize: 15,
    color: 'var(--pub-text-muted)',
    lineHeight: 1.65,
    margin: 0,
  },
  ctaSection: { background: 'linear-gradient(135deg, #2563EB, #DC2626)', color: '#fff', borderRadius: 24, maxWidth: 1100, marginInline: 'auto', marginBottom: 80, textAlign: 'center', padding: '64px 24px' },
  footer: { padding: '28px 56px', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--pub-border)', color: 'var(--pub-text-subtle)', fontSize: 13, flexWrap: 'wrap', gap: 12 },
  footerLinks: { display: 'flex', flexWrap: 'wrap', gap: 16 },
  footerLink: { color: 'var(--pub-text-muted)' },
  footerButton: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: 'var(--pub-text-muted)',
    font: 'inherit',
    cursor: 'pointer',
  },
};

export default Homepage;
