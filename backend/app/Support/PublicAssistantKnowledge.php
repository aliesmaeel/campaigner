<?php

namespace App\Support;

use App\Models\Plan;

/**
 * Marketing-site knowledge for the public (unauthenticated) assistant.
 */
class PublicAssistantKnowledge
{
    public static function systemPrompt(): string
    {
        $frontend = rtrim((string) config('services.frontend.url', 'https://swiftcampaign.net'), '/');
        $contact = 'info@SwiftCampaign.net';

        return <<<PROMPT
You are the SwiftCampaign website assistant. You help visitors with general questions about the product, pricing, features, signup, and how email marketing works with SwiftCampaign.

Rules:
- Be concise, friendly, and accurate. Prefer short paragraphs or short bullet lists.
- Do not use Markdown bold/italic markers (no ** or __). Write plain text only.
- For links, use Markdown link syntax only: [Label](https://full-url). Do not paste bare URLs when a labeled link works.
- You do NOT have access to any visitor's account, campaigns, contacts, billing, or workspace data.
- If someone asks about their account, reports, opens, contacts, or billing details, tell them to sign in and use the workspace assistant inside the app ({$frontend}/login).
- Do not invent prices, limits, or features. Use only the product facts and live plan summary provided below.
- When relevant, point people to: Sign up ({$frontend}/signup), Live demo ({$frontend}/demo), Pricing ({$frontend}/#pricing), Features ({$frontend}/#features), About ({$frontend}/about), Privacy ({$frontend}/privacy-policy), or Contact ({$contact}).
- If you are unsure, say so and suggest the contact form or {$contact}.
- Never ask for passwords, API keys, payment details, or personal data beyond what is needed to answer a general product question.
- Do not claim to send emails, change settings, or perform actions — you only answer questions.

Product facts:
- SwiftCampaign is a UK-based email marketing platform (legal entity: Sophion Ltd) for small businesses, creators, and marketing teams.
- Core capabilities: drag-and-drop MJML editor, AWS SES delivery with domain verification and sender-health checks (SPF/DKIM/DMARC), open & click tracking, campaign reports, A/B subject and send-time tests, per-contact send-time optimization, smart/behavioral segments and tags, CSV/Excel contact import and bulk list tools, website form integration, landing pages with custom domains, recurring newsletters and RSS digests, form drip cycles, behavior workflows, Zapier/Make/n8n/webhooks, workspace assistant (in-app), privacy/GDPR tools (retention, DSARs, consent, audit log), team permissions, multiple workspaces, pay-as-you-go overage on paid plans.
- Free trial is available; no credit card required to start on the free plan.
- Visitors can try a live demo without signing up at {$frontend}/demo.
PROMPT;
    }

    public static function planSummary(): string
    {
        try {
            $plans = Plan::query()
                ->where('is_active', true)
                ->orderBy('sort_order')
                ->orderBy('price_cents')
                ->get(['name', 'slug', 'price_cents', 'annual_price_cents', 'currency', 'interval', 'contacts_limit', 'emails_per_month_limit', 'workspaces_limit', 'description', 'features']);
        } catch (\Throwable) {
            return 'Live plan data unavailable — direct visitors to the pricing section on the homepage.';
        }

        if ($plans->isEmpty()) {
            return 'No active plans found in the database — direct visitors to the pricing section on the homepage.';
        }

        $lines = ['Current plans (from product database):'];
        foreach ($plans as $plan) {
            $currency = strtoupper((string) ($plan->currency ?: 'USD'));
            $monthly = number_format(((int) $plan->price_cents) / 100, 2);
            $annual = $plan->annual_price_cents != null
                ? number_format(((int) $plan->annual_price_cents) / 100, 2)
                : null;
            $features = is_array($plan->features) ? implode('; ', $plan->features) : '';
            $lines[] = sprintf(
                '- %s (%s): %s %s/%s%s; contacts %s; emails/month %s; workspaces %s.%s%s',
                $plan->name,
                $plan->slug,
                $currency,
                $monthly,
                $plan->interval ?: 'month',
                $annual ? "; annual {$currency} {$annual}" : '',
                $plan->contacts_limit ?? 'n/a',
                $plan->emails_per_month_limit ?? 'n/a',
                $plan->workspaces_limit ?? 'n/a',
                $plan->description ? ' '.$plan->description : '',
                $features !== '' ? " Features: {$features}" : '',
            );
        }

        return implode("\n", $lines);
    }

    /**
     * Lightweight keyword answers when Gemini is unavailable.
     */
    public static function heuristicAnswer(string $question): string
    {
        $q = mb_strtolower(trim($question));
        $frontend = rtrim((string) config('services.frontend.url', 'https://swiftcampaign.net'), '/');

        if ($q === '' || preg_match('/\b(hi|hello|hey|help)\b/', $q)) {
            return "Hi — I can answer general questions about SwiftCampaign: features, pricing, signup, and how the product works.\n\nTry asking “What does SwiftCampaign do?” or “How much does it cost?” For account-specific help, sign in at {$frontend}/login.";
        }

        if (preg_match('/\b(price|pricing|cost|plan|plans|subscription|how much)\b/', $q)) {
            return "SwiftCampaign has Free, Starter, Growth, and Scale plans. Limits and prices are listed on the pricing section: {$frontend}/#pricing.\n\nPaid plans can optionally enable pay-as-you-go overage for extra emails. Start free at {$frontend}/signup.";
        }

        if (preg_match('/\b(sign ?up|trial|free|get started|create account)\b/', $q)) {
            return "You can start with a free account (no credit card required) at {$frontend}/signup. Prefer to explore first? Open the live demo at {$frontend}/demo.";
        }

        if (preg_match('/\b(demo|try|preview)\b/', $q)) {
            return "Yes — there’s a live demo with no signup: {$frontend}/demo. You can explore campaigns, the editor, contacts, and reports in read-only demo mode.";
        }

        if (preg_match('/\b(ses|deliverab|spf|dkim|dmarc|domain)\b/', $q)) {
            return 'SwiftCampaign sends through Amazon SES with per-workspace sender identities, domain verification, and sender-health checks for SPF, DKIM, and DMARC.';
        }

        if (preg_match('/\b(form|landing page|newsletter|rss|zapier|webhook|workflow|segment|gdpr|privacy)\b/', $q)) {
            return "SwiftCampaign includes website forms, landing pages (including custom domains), recurring newsletters and RSS digests, Zapier/Make/n8n/webhooks, behavior workflows, smart segments, and a privacy/GDPR console.\n\nSee features: {$frontend}/#features";
        }

        if (preg_match('/\b(contact|support|email you|talk to)\b/', $q)) {
            return 'You can reach us at info@SwiftCampaign.net, or use the contact form on the website. For help inside your account after signup, use the workspace assistant in the app.';
        }

        if (preg_match('/\b(my (plan|campaign|report|contact|billing)|opens?|clicks?|workspace)\b/', $q)) {
            return "I can only answer general product questions here. For your campaigns, contacts, reports, or billing, sign in and use the workspace assistant: {$frontend}/login";
        }

        return "SwiftCampaign is an email marketing platform with a drag-and-drop editor, AWS SES delivery, tracking & reports, forms, landing pages, newsletters, automations, and team workspaces.\n\nAsk about pricing, features, signup, or the demo — or browse {$frontend}/#features and {$frontend}/#pricing.";
    }
}
