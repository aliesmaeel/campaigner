<?php

namespace App\Http\Controllers;

use App\Services\InboundContactService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ApiContactController extends Controller
{
    public function __construct(
        private InboundContactService $inbound,
    ) {}

    public function store(Request $request): JsonResponse
    {
        // Zapier sends Accept: */* — force JSON so validation errors are not HTML redirects.
        $request->headers->set('Accept', 'application/json');

        $apiKey = $this->inbound->authenticateApiKey(
            $request->bearerToken(),
            $request->input('api_key'),
        );

        if (! $apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }

        $workspace = $apiKey->workspace;

        // Coerce Shopify/Zapier string tags before validation (e.g. "['here']" or "vip, newsletter").
        $tagNames = $this->inbound->coerceTagNames($request->input('tags'));
        $request->merge(['tags' => $tagNames === [] ? null : $tagNames]);

        $rules = [
            'email' => 'required|email',
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:50',
            'notes' => 'nullable|string|max:5000',
            'company' => 'nullable|string|max:255',
            'job_title' => 'nullable|string|max:255',
            'business_type' => 'nullable|string|max:255',
            'subscribe' => 'nullable|boolean',
            'source' => 'nullable|string|max:50',
            'tags' => 'nullable|array|max:20',
            'tags.*' => 'string|max:100',
            'gdpr_consent_version' => 'nullable|string|max:20',
            'gdpr_consent_text' => 'nullable|string|max:2000',
        ];

        if ($workspace->require_gdpr_consent) {
            $rules['gdpr_consent'] = 'required|boolean';
        } else {
            $rules['gdpr_consent'] = 'nullable|boolean';
        }

        $data = $request->validate($rules);

        $gdprConsent = array_key_exists('gdpr_consent', $data)
            ? (bool) $data['gdpr_consent']
            : ! $workspace->require_gdpr_consent;

        $result = $this->inbound->ingest(
            apiKey: $apiKey,
            rawPayload: $request->all(),
            formType: $data['source'] ?? 'zapier',
            consentMethod: 'api',
            gdprConsent: $gdprConsent,
            gdprConsentText: $data['gdpr_consent_text'] ?? null,
            gdprConsentVersion: $data['gdpr_consent_version'] ?? null,
            subscribe: (bool) ($data['subscribe'] ?? true),
            ipAddress: $request->ip() ?? '0.0.0.0',
            userAgent: $request->userAgent(),
            extraTagNames: $data['tags'] ?? $tagNames,
        );

        if (! $result['ok']) {
            return response()->json($result['body'], $result['status']);
        }

        $contact = $result['contact']->load('tags');

        return response()->json([
            'success' => true,
            'created' => $result['created'],
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'first_name' => $contact->first_name,
            'last_name' => $contact->last_name,
            'tags' => $contact->tags->pluck('name')->values()->all(),
        ], $result['status']);
    }
}
