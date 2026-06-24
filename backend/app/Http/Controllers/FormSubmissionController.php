<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\FormSubmission;
use App\Models\WorkspaceApiKey;
use App\Services\ContactNormalizationService;
use App\Services\FormLifecycleService;
use App\Services\GdprService;
use App\Services\RateLimitService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FormSubmissionController extends Controller
{
    public function __construct(
        private RateLimitService $rateLimitService,
        private GdprService $gdprService,
        private ContactNormalizationService $normalizer,
    ) {}

    public function store(Request $request): JsonResponse
    {
        $apiKey = $this->authenticateApiKey($request);
        if (! $apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }

        $workspace = $apiKey->workspace;
        $ipAddress = $request->ip() ?? '0.0.0.0';

        $data = $request->validate([
            'email' => 'required|email',
            'form_type' => 'required|string|max:50',
            'gdpr_consent' => 'required|boolean',
            'gdpr_consent_version' => 'nullable|string|max:20',
            'gdpr_consent_text' => 'nullable|string|max:2000',
            'subscribe' => 'nullable|boolean',
        ]);

        if ($workspace->require_gdpr_consent && ! $data['gdpr_consent']) {
            return response()->json([
                'error' => 'GDPR consent is required',
                'field' => 'gdpr_consent',
            ], 400);
        }

        $rateLimitCheck = $this->rateLimitService->checkLimits($data['email'], $ipAddress, $apiKey);

        if (! $rateLimitCheck['allowed']) {
            $this->rateLimitService->logBlock(
                $workspace->id,
                ($rateLimitCheck['reason'] ?? 'unknown') . '_rate_limit',
                $data['email'],
                $request->all(),
                $ipAddress,
            );

            return response()->json([
                'error' => 'Rate limit exceeded',
                'limit_type' => $rateLimitCheck['reason'] ?? 'unknown',
                'reset_at' => $rateLimitCheck['reset_at'] ?? null,
                'current' => $rateLimitCheck['current'] ?? null,
                'allowed' => $rateLimitCheck['limit'] ?? null,
            ], 429);
        }

        $normalized = $this->normalizer->normalizePayload(
            rawData: $request->all(),
            fieldMapping: $apiKey->field_mapping,
            formType: $data['form_type'],
            ipAddress: $ipAddress,
            userAgent: $request->userAgent(),
        );

        $email = $normalized['email'] ?? $data['email'];

        $existing = Contact::where('workspace_id', $workspace->id)
            ->where('email', $email)
            ->first();

        $contactAttributes = array_filter([
            'first_name' => $normalized['first_name'] ?? null,
            'last_name' => $normalized['last_name'] ?? null,
            'phone' => $normalized['phone'] ?? null,
            'notes' => $normalized['notes'] ?? null,
            'date_of_birth' => $normalized['date_of_birth'] ?? null,
            'custom_fields' => $this->mergeCustomFields($existing?->custom_fields, $normalized['custom_fields'] ?? []),
        ], fn ($v) => $v !== null);

        if (($data['subscribe'] ?? true) && ! $existing?->subscribed_at) {
            $contactAttributes['subscribed_at'] = now();
            $contactAttributes['unsubscribed_at'] = null;
            $contactAttributes['is_active'] = true;
        }

        $contact = Contact::updateOrCreate(
            ['workspace_id' => $workspace->id, 'email' => $email],
            $contactAttributes,
        );

        $this->gdprService->recordConsent(
            contact: $contact,
            granted: true,
            method: 'form',
            formSource: $data['form_type'],
            ipAddress: $ipAddress,
            userAgent: $request->userAgent(),
            consentText: $data['gdpr_consent_text'] ?? null,
            consentVersion: $data['gdpr_consent_version'] ?? '1.0',
        );

        $submission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'workspace_api_key_id' => $apiKey->id,
            'form_type' => $data['form_type'],
            'raw_data' => $request->all(),
            'normalized_data' => $normalized,
            'ip_address' => $ipAddress,
            'user_agent' => $request->userAgent(),
            'gdpr_consent' => true,
        ]);

        app(FormLifecycleService::class)->handleFormSubmission($contact, $apiKey, $submission);

        $apiKey->update(['last_used_at' => now()]);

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

    private function authenticateApiKey(Request $request): ?WorkspaceApiKey
    {
        $token = $request->bearerToken() ?? $request->input('api_key');

        if (! $token) {
            return null;
        }

        return WorkspaceApiKey::findByPlainKey($token)?->load(['workspace', 'lifecycleSteps.emailTemplate']);
    }

    /**
     * @param  array<string, mixed>|null  $existing
     * @param  array<string, mixed>  $incoming
     * @return array<string, mixed>
     */
    private function mergeCustomFields(?array $existing, array $incoming): array
    {
        return array_merge($existing ?? [], $incoming);
    }
}
