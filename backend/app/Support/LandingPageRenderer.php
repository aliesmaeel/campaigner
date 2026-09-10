<?php

namespace App\Support;

use App\Models\LandingPage;
use App\Models\Workspace;
use Illuminate\View\View;

/** Builds the public landing page view. Used by the public route and the editor's HTML export. */
class LandingPageRenderer
{
    public static function view(LandingPage $page, Workspace $workspace): View
    {
        $styles = array_merge(LandingPageStarters::defaultStyles(), $page->styles ?? []);
        $formSettings = array_merge(LandingPageStarters::defaultFormSettings(), $page->form_settings ?? []);
        $thankYou = array_merge(LandingPageStarters::defaultThankYou(), $page->thank_you ?? []);
        $apiBase = rtrim((string) config('services.campaigner.public_api_url'), '/');

        return view('landing-pages.show', [
            'page' => $page,
            'workspace' => $workspace,
            'blocks' => $page->blocks ?? [],
            'styles' => $styles,
            'formSettings' => $formSettings,
            'thankYou' => $thankYou,
            'seo' => $page->seo ?? [],
            'submitUrl' => $apiBase.'/api/public/pages/'.$page->public_id.'/submit',
            'requireGdpr' => (bool) $workspace->require_gdpr_consent,
            'gdprText' => $formSettings['gdpr_consent_text']
                ?: ($workspace->gdpr_consent_text ?: 'I agree to receive emails and accept the privacy policy.'),
            'privacyUrl' => $formSettings['privacy_policy_url']
                ?: $workspace->privacy_policy_url,
        ]);
    }
}
