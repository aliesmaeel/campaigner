import sitemapConfig from './sitemap.json';

/** Public site copy — update contact email / legal name before production. */
export const SITE_NAME = 'SwiftCampaign';

/** ISO date shown on legal / about pages; keep in sync with sitemap.json lastmod fields. */
export const LEGAL_LAST_UPDATED = '29 May 2026';
export const LEGAL_LAST_UPDATED_ISO = '2026-05-29';

/** Indexable marketing paths (excludes login, app, auth). Used for SEO consistency checks. */
export const PUBLIC_SITEMAP_PATHS = sitemapConfig.entries.map((entry) => entry.path);
export const LEGAL_NAME = 'Sophion Ltd';
export const CONTACT_EMAIL = 'info@SwiftCampaign.net';

/** Production site origin (no trailing slash). Override with REACT_APP_SITE_URL at build time. */
export const SITE_URL = (process.env.REACT_APP_SITE_URL || 'https://swiftcampaign.net').replace(/\/$/, '');

export const DEFAULT_SEO_DESCRIPTION =
  'SwiftCampaign helps small businesses and marketing teams send beautiful email campaigns with AWS SES delivery, a drag-and-drop editor, contact management, and real-time engagement analytics.';

export const DEFAULT_OG_IMAGE = `${SITE_URL}/logo.png`;
export const ORG_LOGO_IMAGE = `${SITE_URL}/favicon-192x192.png`;
export const HOMEPAGE_SEO_TITLE = 'SwiftCampaign — Email marketing platform for growing teams';

export const DEFAULT_SEO_KEYWORDS =
  'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing, newsletter software, drag and drop email editor, AWS SES, contact management, engagement analytics, small business email marketing';

export const EMAIL_CAMPAIGNS_SEO_TITLE = 'Email Campaign Software — Create, Send & Track Campaigns';
export const EMAIL_CAMPAIGNS_SEO_DESCRIPTION =
  'Create and send email campaigns with SwiftCampaign. Drag-and-drop editor, AWS SES delivery, open and click tracking, contact lists, and campaign reports — with a free trial.';
export const EMAIL_CAMPAIGNS_SEO_KEYWORDS =
  'email campaign, email campaigns, email campaign software, create email campaign, send email campaign, email campaign tool, email campaign analytics, newsletter campaigns, AWS SES';

export const SEO_KEYWORDS_BY_PATH = {
  '/': DEFAULT_SEO_KEYWORDS,
  '/email-campaigns': EMAIL_CAMPAIGNS_SEO_KEYWORDS,
  '/demo': 'email campaign demo, email marketing demo, campaign editor demo, email analytics preview, SwiftCampaign demo',
  '/about': 'SwiftCampaign, email marketing platform, Amazon SES, UK email SaaS, small business marketing',
  '/signup': 'email marketing free trial, sign up email marketing, newsletter software trial, SwiftCampaign signup',
  '/privacy-policy': 'SwiftCampaign privacy, email marketing privacy policy, data protection',
  '/refund-policy': 'SwiftCampaign refund, subscription refund policy',
  '/login': 'SwiftCampaign login',
};

export function getSeoKeywords(path = '/') {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return SEO_KEYWORDS_BY_PATH[normalized] ?? DEFAULT_SEO_KEYWORDS;
}

/** Hardcoded SEO fallbacks when the API is unavailable or a field is unset. */
export const SEO_FALLBACKS_BY_PATH = {
  '/': {
    title: HOMEPAGE_SEO_TITLE,
    description: 'Create and send email campaigns your audience actually opens. Drag-and-drop editor, AWS SES delivery, contact management, and engagement analytics — with a free trial.',
    keywords: 'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing platform, newsletter software, AWS SES',
    noindex: false,
  },
  '/email-campaigns': {
    title: EMAIL_CAMPAIGNS_SEO_TITLE,
    description: EMAIL_CAMPAIGNS_SEO_DESCRIPTION,
    keywords: EMAIL_CAMPAIGNS_SEO_KEYWORDS,
    noindex: false,
  },
  '/demo': {
    title: 'Live demo',
    description: 'Explore a live SwiftCampaign demo — create email campaigns, use the drag-and-drop editor, manage contacts, and view engagement analytics. No signup required.',
    keywords: SEO_KEYWORDS_BY_PATH['/demo'],
    noindex: false,
  },
  '/about': {
    title: 'About',
    description: `Learn about ${SITE_NAME}: a UK-based email marketing platform for small businesses, with Amazon SES delivery, unsubscribe handling, and team workspaces.`,
    keywords: SEO_KEYWORDS_BY_PATH['/about'],
    noindex: false,
  },
  '/signup': {
    title: 'Start free trial',
    description: 'Create your SwiftCampaign account and start a free 14-day trial. No credit card required — visual editor, AWS SES delivery, and analytics included.',
    keywords: SEO_KEYWORDS_BY_PATH['/signup'],
    noindex: false,
  },
  '/privacy-policy': {
    title: 'Privacy Policy',
    description: `Privacy policy for ${SITE_NAME}: how we collect, use, and protect personal data when you use our email marketing platform.`,
    keywords: SEO_KEYWORDS_BY_PATH['/privacy-policy'],
    noindex: false,
  },
  '/refund-policy': {
    title: 'Refund Policy',
    description: 'SwiftCampaign refund policy: full refund within 24 hours of your first paid subscription, plus how we handle billing errors.',
    keywords: SEO_KEYWORDS_BY_PATH['/refund-policy'],
    noindex: false,
  },
  '/login': {
    title: 'Sign in',
    description: 'Sign in to your SwiftCampaign workspace.',
    keywords: SEO_KEYWORDS_BY_PATH['/login'],
    noindex: true,
  },
};

export function getSeoFallback(path = '/') {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return SEO_FALLBACKS_BY_PATH[normalized] ?? {
    title: null,
    description: DEFAULT_SEO_DESCRIPTION,
    keywords: DEFAULT_SEO_KEYWORDS,
    noindex: false,
  };
}

/** Schema.org JSON-LD for the marketing homepage. */
export function homepageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: SITE_NAME,
        legalName: LEGAL_NAME,
        url: SITE_URL,
        logo: ORG_LOGO_IMAGE,
        email: CONTACT_EMAIL,
      },
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: SITE_URL,
        description: DEFAULT_SEO_DESCRIPTION,
        publisher: { '@type': 'Organization', name: SITE_NAME },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'SoftwareApplication',
        name: SITE_NAME,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'Email Campaign Software',
        operatingSystem: 'Web',
        url: SITE_URL,
        description: DEFAULT_SEO_DESCRIPTION,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          description: 'Free trial available',
        },
      },
    ],
  };
}

const EMAIL_CAMPAIGN_FAQ = [
  {
    question: 'What is an email campaign?',
    answer:
      'An email campaign is a coordinated set of marketing emails sent to a defined audience — for example a product launch, newsletter, or promotional offer. SwiftCampaign lets you design each email, choose who receives it, schedule delivery, and measure opens and clicks.',
  },
  {
    question: 'How do I create an email campaign?',
    answer:
      'Sign up for SwiftCampaign, import or add opted-in contacts, design your email in the drag-and-drop editor, choose your audience segment, and send or schedule the campaign. You can preview on desktop and mobile before it goes out.',
  },
  {
    question: 'Can I track email campaign performance?',
    answer:
      'Yes. Every email campaign includes delivery, open, and click tracking. Reports show funnel metrics, per-link click rates, and exportable lists of contacts who engaged.',
  },
  {
    question: 'What makes SwiftCampaign different for email campaigns?',
    answer:
      'SwiftCampaign combines a visual email editor, Amazon SES delivery, built-in unsubscribe handling, and real-time engagement analytics in one workspace — without enterprise pricing or complexity.',
  },
];

/** Schema.org JSON-LD for the /email-campaigns landing page. */
export function emailCampaignsJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: EMAIL_CAMPAIGNS_SEO_TITLE,
        url: `${SITE_URL}/email-campaigns`,
        description: EMAIL_CAMPAIGNS_SEO_DESCRIPTION,
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
      },
      {
        '@type': 'SoftwareApplication',
        name: SITE_NAME,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'Email Campaign Software',
        operatingSystem: 'Web',
        url: `${SITE_URL}/email-campaigns`,
        description: EMAIL_CAMPAIGNS_SEO_DESCRIPTION,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          description: 'Free trial available',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: EMAIL_CAMPAIGN_FAQ.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
    ],
  };
}

/** Short “who we are” — shown on homepage, about, and privacy policy. */
export const WHO_WE_ARE =
  'We are a UK-based team building SwiftCampaign: a focused email marketing platform for small businesses, creators, and marketing teams who want professional campaigns without enterprise complexity or opaque pricing.';

/** Brief explanation of what the app does (reviewers, visitors, legal pages). */
export const APP_EXPLANATION =
  'SwiftCampaign is a subscription web app. You create a workspace, import contacts who have opted in to receive your emails, design campaigns in a visual editor, and send newsletters and updates through Amazon SES. We provide delivery, unsubscribe links, bounce and complaint handling, team permissions, and analytics—you stay in control of your audience and your brand.';

export const HOMEPAGE_ABOUT_TEASER =
  'Build and send professional campaigns in minutes, then track opens and clicks in one clean dashboard. SwiftCampaign gives small teams the tools they need to grow with confidence—without enterprise complexity.';
