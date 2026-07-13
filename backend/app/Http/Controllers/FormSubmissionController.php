<?php

namespace App\Http\Controllers;

use App\Services\InboundContactService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FormSubmissionController extends Controller
{
    public function __construct(
        private InboundContactService $inbound,
    ) {}

    public function store(Request $request): JsonResponse
    {
        $apiKey = $this->inbound->authenticateApiKey(
            $request->bearerToken(),
            $request->input('api_key'),
        );

        if (! $apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }

        $data = $request->validate([
            'email' => 'required|email',
            'form_type' => 'required|string|max:50',
            'gdpr_consent' => 'required|boolean',
            'gdpr_consent_version' => 'nullable|string|max:20',
            'gdpr_consent_text' => 'nullable|string|max:2000',
            'subscribe' => 'nullable|boolean',
        ]);

        $result = $this->inbound->ingest(
            apiKey: $apiKey,
            rawPayload: $request->all(),
            formType: $data['form_type'],
            consentMethod: 'form',
            // Match prior form behavior: after the GDPR gate, always record consent as granted.
            gdprConsent: (bool) $data['gdpr_consent'] || ! $apiKey->workspace->require_gdpr_consent,
            gdprConsentText: $data['gdpr_consent_text'] ?? null,
            gdprConsentVersion: $data['gdpr_consent_version'] ?? null,
            subscribe: (bool) ($data['subscribe'] ?? true),
            ipAddress: $request->ip() ?? '0.0.0.0',
            userAgent: $request->userAgent(),
        );

        if (! $result['ok']) {
            return response()->json($result['body'], $result['status']);
        }

        $contact = $result['contact'];
        $normalized = $result['normalized'];

        return response()->json([
            'success' => true,
            'contact_id' => $contact->id,
            'first_name' => $contact->first_name,
            'last_name' => $contact->last_name,
            'name_format' => $normalized['name_format'] ?? 'unknown',
            'company' => $contact->custom_fields['company'] ?? null,
            'business_type' => $contact->custom_fields['business_type'] ?? null,
        ], 201);
    }
}
