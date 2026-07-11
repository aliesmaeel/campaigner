<?php

namespace App\Support;

use App\Models\SiteSeoPage;

/**
 * Hardcoded SEO fallbacks — keep in sync with frontend/src/constants/site.js.
 */
class SiteSeoFallbacks
{
    public const SITE_NAME = 'SwiftCampaign';

    public const DEFAULT_SEO_DESCRIPTION =
        'SwiftCampaign helps small businesses and marketing teams send beautiful email campaigns with AWS SES delivery, a drag-and-drop editor, contact management, and real-time engagement analytics.';

    public const DEFAULT_SEO_KEYWORDS =
        'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing, newsletter software, drag and drop email editor, AWS SES, contact management, engagement analytics, small business email marketing';

    public const HOMEPAGE_SEO_TITLE = 'SwiftCampaign — Email marketing platform for growing teams';

    public const EMAIL_CAMPAIGNS_SEO_TITLE = 'Email Campaign Software — Create, Send & Track Campaigns';

    public const EMAIL_CAMPAIGNS_SEO_DESCRIPTION =
        'Create and send email campaigns with SwiftCampaign. Drag-and-drop editor, AWS SES delivery, open and click tracking, contact lists, and campaign reports — with a free trial.';

    public const EMAIL_CAMPAIGNS_SEO_KEYWORDS =
        'email campaign, email campaigns, email campaign software, create email campaign, send email campaign, email campaign tool, email campaign analytics, newsletter campaigns, AWS SES';

    private const KEYWORDS_BY_PATH = [
        '/' => self::DEFAULT_SEO_KEYWORDS,
        '/email-campaigns' => self::EMAIL_CAMPAIGNS_SEO_KEYWORDS,
        '/demo' => 'email campaign demo, email marketing demo, campaign editor demo, email analytics preview, SwiftCampaign demo',
        '/about' => 'SwiftCampaign, email marketing platform, Amazon SES, UK email SaaS, small business marketing',
        '/signup' => 'email marketing free trial, sign up email marketing, newsletter software trial, SwiftCampaign signup',
        '/privacy-policy' => 'SwiftCampaign privacy, email marketing privacy policy, data protection',
        '/refund-policy' => 'SwiftCampaign refund, subscription refund policy',
        '/login' => 'SwiftCampaign login',
    ];

    private const FALLBACKS_BY_PATH = [
        '/' => [
            'title' => self::HOMEPAGE_SEO_TITLE,
            'description' => 'Create and send email campaigns your audience actually opens. Drag-and-drop editor, AWS SES delivery, contact management, and engagement analytics — with a free trial.',
            'keywords' => 'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing platform, newsletter software, AWS SES',
            'noindex' => false,
        ],
        '/email-campaigns' => [
            'title' => self::EMAIL_CAMPAIGNS_SEO_TITLE,
            'description' => self::EMAIL_CAMPAIGNS_SEO_DESCRIPTION,
            'keywords' => self::EMAIL_CAMPAIGNS_SEO_KEYWORDS,
            'noindex' => false,
        ],
        '/demo' => [
            'title' => 'Live demo',
            'description' => 'Explore a live SwiftCampaign demo — create email campaigns, use the drag-and-drop editor, manage contacts, and view engagement analytics. No signup required.',
            'keywords' => 'email campaign demo, email marketing demo, campaign editor demo, email analytics preview, SwiftCampaign demo',
            'noindex' => false,
        ],
        '/about' => [
            'title' => 'About',
            'description' => 'Learn about SwiftCampaign: a UK-based email marketing platform for small businesses, with Amazon SES delivery, unsubscribe handling, and team workspaces.',
            'keywords' => 'SwiftCampaign, email marketing platform, Amazon SES, UK email SaaS, small business marketing',
            'noindex' => false,
        ],
        '/signup' => [
            'title' => 'Start free trial',
            'description' => 'Create your SwiftCampaign account and start a free 14-day trial. No credit card required — visual editor, AWS SES delivery, and analytics included.',
            'keywords' => 'email marketing free trial, sign up email marketing, newsletter software trial, SwiftCampaign signup',
            'noindex' => false,
        ],
        '/privacy-policy' => [
            'title' => 'Privacy Policy',
            'description' => 'Privacy policy for SwiftCampaign: how we collect, use, and protect personal data when you use our email marketing platform.',
            'keywords' => 'SwiftCampaign privacy, email marketing privacy policy, data protection',
            'noindex' => false,
        ],
        '/refund-policy' => [
            'title' => 'Refund Policy',
            'description' => 'SwiftCampaign refund policy: full refund within 24 hours of your first paid subscription, plus how we handle billing errors.',
            'keywords' => 'SwiftCampaign refund, subscription refund policy',
            'noindex' => false,
        ],
        '/login' => [
            'title' => 'Sign in',
            'description' => 'Sign in to your SwiftCampaign workspace.',
            'keywords' => 'SwiftCampaign login',
            'noindex' => true,
        ],
    ];

    public static function forPath(string $path): array
    {
        $path = SiteSeoPage::normalizePath($path);

        return self::FALLBACKS_BY_PATH[$path] ?? [
            'title' => null,
            'description' => self::DEFAULT_SEO_DESCRIPTION,
            'keywords' => self::KEYWORDS_BY_PATH[$path] ?? self::DEFAULT_SEO_KEYWORDS,
            'noindex' => false,
        ];
    }
}
