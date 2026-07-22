<?php

namespace App\Http\Controllers;

use App\Models\LandingPage;
use App\Services\InboundContactService;
use App\Support\LandingPageStarters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class PublicLandingPageController extends Controller
{
    public function __construct(
        private InboundContactService $inbound,
    ) {}

    public function home(Request $request): View
    {
        $workspace = $request->attributes->get('pages_workspace');

        $page = LandingPage::where('workspace_id', $workspace->id)
            ->where('status', 'published')
            ->where('slug', 'join')
            ->first();

        if (! $page) {
            $page = LandingPage::where('workspace_id', $workspace->id)
                ->where('status', 'published')
                ->orderBy('published_at')
                ->first();
        }

        if (! $page) {
            abort(404, 'No published landing page found.');
        }

        return $this->renderPage($page, $workspace);
    }

    public function show(Request $request, string $slug): View
    {
        $workspace = $request->attributes->get('pages_workspace');
        $slug = (string) $request->route('slug', $slug);

        $page = LandingPage::where('workspace_id', $workspace->id)
            ->where('status', 'published')
            ->where('slug', $slug)
            ->firstOrFail();

        return $this->renderPage($page, $workspace);
    }

    public function submit(Request $request, string $publicId): JsonResponse
    {
        $page = LandingPage::where('public_id', $publicId)
            ->where('status', 'published')
            ->with('workspace')
            ->first();

        if (! $page || ! $page->workspace) {
            return response()->json(['error' => 'Page not found'], 404);
        }

        $workspace = $page->workspace;
        $formSettings = $page->form_settings ?? LandingPageStarters::defaultFormSettings();
        $thankYou = $page->thank_you ?? LandingPageStarters::defaultThankYou();

        $rules = [
            'email' => 'required|email',
            'gdpr_consent' => 'nullable|boolean',
            'gdpr_consent_version' => 'nullable|string|max:20',
            'gdpr_consent_text' => 'nullable|string|max:2000',
        ];

        if (! empty($formSettings['collect_first_name'])) {
            $rules['first_name'] = 'nullable|string|max:255';
        }
        if (! empty($formSettings['collect_last_name'])) {
            $rules['last_name'] = 'nullable|string|max:255';
        }
        if (! empty($formSettings['collect_phone'])) {
            $rules['phone'] = 'nullable|string|max:50';
        }
        if (! empty($formSettings['collect_company'])) {
            $rules['company'] = 'nullable|string|max:255';
        }
        if (! empty($formSettings['collect_business_type'])) {
            $rules['business_type'] = 'nullable|string|max:255';
        }
        if (! empty($formSettings['collect_notes'])) {
            $rules['notes'] = 'nullable|string|max:5000';
        }

        $data = $request->validate($rules);

        $consentText = $data['gdpr_consent_text']
            ?? ($formSettings['gdpr_consent_text'] ?? null)
            ?? $workspace->gdpr_consent_text;

        $gdprConsent = (bool) ($data['gdpr_consent'] ?? false);
        if (! $workspace->require_gdpr_consent) {
            $gdprConsent = true;
        }

        $result = $this->inbound->ingestLandingPage(
            workspace: $workspace,
            rawPayload: $request->all(),
            formType: 'landing_page',
            consentMethod: 'landing_page',
            gdprConsent: $gdprConsent,
            gdprConsentText: $consentText,
            gdprConsentVersion: $data['gdpr_consent_version'] ?? '1.0',
            subscribe: true,
            ipAddress: $request->ip() ?? '0.0.0.0',
            userAgent: $request->userAgent(),
            tagIds: $formSettings['tag_ids'] ?? [],
        );

        if (! $result['ok']) {
            return response()->json($result['body'], $result['status']);
        }

        return response()->json([
            'success' => true,
            'thank_you' => [
                'mode' => $thankYou['mode'] ?? 'message',
                'message' => $thankYou['message'] ?? 'Thank you!',
                'redirect_url' => $thankYou['redirect_url'] ?? null,
            ],
        ], $result['status']);
    }

    private function renderPage(LandingPage $page, $workspace): View
    {
        $styles = array_merge(LandingPageStarters::defaultStyles(), $page->styles ?? []);
        $formSettings = array_merge(LandingPageStarters::defaultFormSettings(), $page->form_settings ?? []);
        $thankYou = array_merge(LandingPageStarters::defaultThankYou(), $page->thank_you ?? []);
        $seo = $page->seo ?? [];
        $apiBase = rtrim((string) config('services.campaigner.public_api_url'), '/');

        return view('landing-pages.show', [
            'page' => $page,
            'workspace' => $workspace,
            'blocks' => $page->blocks ?? [],
            'styles' => $styles,
            'formSettings' => $formSettings,
            'thankYou' => $thankYou,
            'seo' => $seo,
            'submitUrl' => $apiBase.'/api/public/pages/'.$page->public_id.'/submit',
            'requireGdpr' => (bool) $workspace->require_gdpr_consent,
            'gdprText' => $formSettings['gdpr_consent_text']
                ?: ($workspace->gdpr_consent_text ?: 'I agree to receive emails and accept the privacy policy.'),
            'privacyUrl' => $formSettings['privacy_policy_url']
                ?: $workspace->privacy_policy_url,
        ]);
    }
}
