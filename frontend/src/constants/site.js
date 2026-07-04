import sitemapConfig from './sitemap.json';

/** Public site copy — update contact email / legal name before production. */
export const SITE_NAME = 'SwiftCampaign';

/** ISO date shown on legal / about pages; keep in sync with sitemap.json lastmod fields. */
export const LEGAL_LAST_UPDATED = '29 May 2026';
export const LEGAL_LAST_UPDATED_ISO = '2026-05-29';

/** Indexable marketing paths (excludes login, app, auth). Used for SEO consistency checks. */
export const PUBLIC_SITEMAP_PATHS = sitemapConfig.entries.map((entry) => entry.path);
export const LEGAL_NAME = 'Sophion Ltd';
export const CONTACT_EMAIL = 'info@sophion.co.uk';

/** Production site origin (no trailing slash). Override with REACT_APP_SITE_URL at build time. */
export const SITE_URL = (process.env.REACT_APP_SITE_URL || 'https://swiftcampaign.net').replace(/\/$/, '');

export const DEFAULT_SEO_DESCRIPTION =
  'SwiftCampaign helps small businesses and marketing teams send beautiful email campaigns with AWS SES delivery, a drag-and-drop editor, contact management, and real-time engagement analytics.';

export const DEFAULT_OG_IMAGE = `${SITE_URL}/logo.png`;

export const DEFAULT_SEO_KEYWORDS =
  'email marketing, email campaigns, newsletter software, drag and drop email editor, AWS SES, contact management, engagement analytics, small business email marketing';

export const SEO_KEYWORDS_BY_PATH = {
  '/': DEFAULT_SEO_KEYWORDS,
  '/demo': 'email marketing demo, campaign editor demo, email analytics preview, SwiftCampaign demo',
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
        logo: `${SITE_URL}/logo.png`,
        email: CONTACT_EMAIL,
      },
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: SITE_URL,
        description: DEFAULT_SEO_DESCRIPTION,
        publisher: { '@type': 'Organization', name: SITE_NAME },
      },
      {
        '@type': 'SoftwareApplication',
        name: SITE_NAME,
        applicationCategory: 'BusinessApplication',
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

/** Short “who we are” — shown on homepage, about, and privacy policy. */
export const WHO_WE_ARE =
  'We are a UK-based team building SwiftCampaign: a focused email marketing platform for small businesses, creators, and marketing teams who want professional campaigns without enterprise complexity or opaque pricing.';

/** Brief explanation of what the app does (reviewers, visitors, legal pages). */
export const APP_EXPLANATION =
  'SwiftCampaign is a subscription web app. You create a workspace, import contacts who have opted in to receive your emails, design campaigns in a visual editor, and send newsletters and updates through Amazon SES. We provide delivery, unsubscribe links, bounce and complaint handling, team permissions, and analytics—you stay in control of your audience and your brand.';
