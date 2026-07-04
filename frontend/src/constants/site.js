/** Public site copy — update contact email / legal name before production. */
export const SITE_NAME = 'SwiftCampaign';
export const LEGAL_NAME = 'Sophion Ltd';
export const CONTACT_EMAIL = 'info@sophion.co.uk';

/** Production site origin (no trailing slash). Override with REACT_APP_SITE_URL at build time. */
export const SITE_URL = (process.env.REACT_APP_SITE_URL || 'https://swiftcampaign.cloud').replace(/\/$/, '');

export const DEFAULT_SEO_DESCRIPTION =
  'SwiftCampaign helps small businesses and marketing teams send beautiful email campaigns with AWS SES delivery, a drag-and-drop editor, contact management, and real-time engagement analytics.';

export const DEFAULT_OG_IMAGE = `${SITE_URL}/logo.png`;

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
