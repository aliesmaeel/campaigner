<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
        'sns_topic_arn' => env('SES_SNS_TOPIC_ARN'),
        'config_set_prefix' => env('SES_CONFIG_SET_PREFIX', 'campaigner-user'),
        // Optional: dedicated click-tracking subdomain with SES DNS configured (not the sending domain)
        'click_tracking_domain' => env('SES_CLICK_TRACKING_DOMAIN'),
        // SQS poller for SES events. Leave empty to keep HTTPS-webhook-only intake.
        'sqs_queue_url' => env('SES_SQS_QUEUE_URL'),
        'sqs_dlq_url' => env('SES_SQS_DLQ_URL'),
        'sqs_wait_seconds' => (int) env('SES_SQS_WAIT_SECONDS', 20),
        'sqs_max_messages' => (int) env('SES_SQS_MAX_MESSAGES', 10),
        'sqs_visibility_timeout' => (int) env('SES_SQS_VISIBILITY_TIMEOUT', 120),
        // Local/dev must not consume the production queue. Enable only for a dedicated non-prod queue.
        'sqs_consume' => filter_var(env('SES_SQS_CONSUME', false), FILTER_VALIDATE_BOOLEAN),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URL'),
    ],

    'stripe' => [
        'key' => env('STRIPE_KEY'),
        'secret' => env('STRIPE_SECRET'),
        'webhook_secret' => env('STRIPE_WEBHOOK_SECRET'),
        'currency' => env('CASHIER_CURRENCY', 'usd'),
    ],

    'frontend' => [
        'url' => env('FRONTEND_URL', 'http://localhost:3000'),
        'build_path' => env('FRONTEND_BUILD_PATH', '../frontend/build'),
    ],

    'demo' => [
        'enabled' => env('DEMO_ENABLED', true),
        'user_email' => env('DEMO_USER_EMAIL', 'demo@swiftcampaign.net'),
        'workspace_slug' => env('DEMO_WORKSPACE_SLUG', 'demo'),
        'token_ttl_minutes' => (int) env('DEMO_TOKEN_TTL_MINUTES', 120),
    ],

    'campaigner' => [
        // Public API origin (ngrok in local). Used for Zapier webhooks & related public routes.
        'public_api_url' => env('PUBLIC_API_URL', env('UNSUBSCRIBE_URL', env('APP_URL', 'http://localhost'))),
        // Public base URL for signed unsubscribe links (/api/unsubscribe/… on this host)
        'unsubscribe_url' => env('UNSUBSCRIBE_URL', env('PUBLIC_API_URL', env('APP_URL', 'http://localhost'))),
        // Public base URL for hosted email images (must be reachable by inbox clients)
        'asset_url' => env('ASSET_URL', env('APP_URL', 'http://localhost')),
        // Hosted landing pages: {subdomain}.{pages_domain}[:port]/{slug}
        'pages_domain' => env('PAGES_DOMAIN', 'pages.swiftcampaign.net'),
        'pages_scheme' => env('PAGES_SCHEME', 'https'),
        // Explicit port for local artisan serve (e.g. 8000). Empty = derive from APP_URL when scheme is http.
        'pages_port' => env('PAGES_PORT'),
        // Custom domain SSL via Certbot on the nginx host (disable locally).
        'pages_ssl_enabled' => filter_var(env('PAGES_SSL_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'pages_certbot_bin' => env('PAGES_CERTBOT_BIN', 'certbot'),
        'pages_nginx_snippet_path' => env('PAGES_NGINX_SNIPPET_PATH', '/etc/nginx/sites-enabled/pages-custom'),
        'pages_nginx_reload_cmd' => env('PAGES_NGINX_RELOAD_CMD', 'nginx -s reload'),
        'pages_webroot' => env('PAGES_WEBROOT', base_path('public')),
        // Full nginx upstream: unix:/run/php/php8.3-fpm.sock OR 127.0.0.1:20008
        'pages_php_fpm_sock' => env('PAGES_PHP_FPM_SOCK', 'unix:/run/php/php8.3-fpm.sock'),
    ],

    'mxtoolbox' => [
        'api_key' => env('MXTOOLBOX_API_KEY'),
        'base_url' => env('MXTOOLBOX_BASE_URL', 'https://api.mxtoolbox.com/api/v1'),
        'cache_seconds' => (int) env('MXTOOLBOX_CACHE_SECONDS', 3600),
        'timeout' => (int) env('MXTOOLBOX_TIMEOUT', 3),
        'connect_timeout' => (int) env('MXTOOLBOX_CONNECT_TIMEOUT', 2),
    ],

    'dns_check' => [
        // public = Cloudflare DNS-over-HTTPS (consistent across environments); system = host resolver
        'resolver' => env('DNS_CHECK_RESOLVER', 'public'),
    ],

    /*
    | Statistics assistant — NL → structured report intents.
    | Driver: gemini (Google AI) or heuristic (keyword matching, no API key).
    | Default: gemini when GEMINI_API_KEY is set, otherwise heuristic.
    */
    'assistant' => [
        'driver' => env('ASSISTANT_DRIVER') ?: (env('GEMINI_API_KEY') ? 'gemini' : 'heuristic'),
        'rate_limit_per_hour' => (int) env('ASSISTANT_RATE_LIMIT_PER_HOUR', 30),
        // Public marketing-site chatbot (IP-based, no auth)
        'public_rate_limit_per_hour' => (int) env('PUBLIC_ASSISTANT_RATE_LIMIT_PER_HOUR', 20),
        'gemini' => [
            'api_key' => env('GEMINI_API_KEY'),
            'model' => env('GEMINI_MODEL', 'gemini-flash-lite-latest'),
            'base_url' => env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
            'timeout' => (int) env('GEMINI_TIMEOUT', 20),
        ],
    ],

];
