<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\FormSubmission;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use App\Support\ContactIntakeGuard;

class InboundContactService
{
    public function __construct(
        private RateLimitService $rateLimitService,
        private GdprService $gdprService,
        private ContactNormalizationService $normalizer,
        private FormLifecycleService $lifecycle,
        private ContactTaggingService $tagging,
        private WorkflowTriggerService $workflows,
    ) {}

    /**
     * Upsert a contact from an API-key authenticated inbound payload.
     *
     * @param  array<string, mixed>  $rawPayload
     * @param  list<string>  $extraTagNames
     * @return array{
     *   ok: true,
     *   contact: Contact,
     *   created: bool,
     *   normalized: array<string, mixed>,
     *   status: int
     * }|array{
     *   ok: false,
     *   status: int,
     *   body: array<string, mixed>
     * }
     */
    public function ingest(
        WorkspaceApiKey $apiKey,
        array $rawPayload,
        string $formType,
        string $consentMethod,
        bool $gdprConsent,
        ?string $gdprConsentText,
        ?string $gdprConsentVersion,
        bool $subscribe,
        string $ipAddress,
        ?string $userAgent,
        array $extraTagNames = [],
    ): array {
        $workspace = $apiKey->workspace;
        $email = strtolower(trim((string) ($rawPayload['email'] ?? '')));

        if ($workspace->require_gdpr_consent && ! $gdprConsent) {
            return [
                'ok' => false,
                'status' => 400,
                'body' => [
                    'error' => 'GDPR consent is required',
                    'field' => 'gdpr_consent',
                ],
            ];
        }

        $rateLimitCheck = $this->rateLimitService->checkLimits($email, $ipAddress, $apiKey);

        if (! $rateLimitCheck['allowed']) {
            $this->rateLimitService->logBlock(
                $workspace->id,
                ($rateLimitCheck['reason'] ?? 'unknown') . '_rate_limit',
                $email,
                $rawPayload,
                $ipAddress,
            );

            return [
                'ok' => false,
                'status' => 429,
                'body' => [
                    'error' => 'Rate limit exceeded',
                    'limit_type' => $rateLimitCheck['reason'] ?? 'unknown',
                    'reset_at' => $rateLimitCheck['reset_at'] ?? null,
                    'current' => $rateLimitCheck['current'] ?? null,
                    'allowed' => $rateLimitCheck['limit'] ?? null,
                ],
            ];
        }

        $normalized = $this->normalizer->normalizePayload(
            rawData: $rawPayload,
            fieldMapping: $apiKey->field_mapping,
            formType: $formType,
            ipAddress: $ipAddress,
            userAgent: $userAgent,
        );

        $email = $normalized['email'] ?? $email;

        $tagNames = $this->coerceTagNames($extraTagNames);
        if (! empty($normalized['_tags']) && is_array($normalized['_tags'])) {
            $tagNames = $this->coerceTagNames(array_merge($tagNames, $normalized['_tags']));
        }

        $upsert = $this->upsertInboundContact(
            workspace: $workspace,
            email: $email,
            normalized: $normalized,
            subscribe: $subscribe,
        );

        if (! $upsert['ok']) {
            return $upsert;
        }

        $contact = $upsert['contact'];
        $created = $upsert['created'];

        if ($gdprConsent) {
            $this->gdprService->recordConsent(
                contact: $contact,
                granted: true,
                method: $consentMethod,
                formSource: $formType,
                ipAddress: $ipAddress,
                userAgent: $userAgent,
                consentText: $gdprConsentText,
                consentVersion: $gdprConsentVersion ?? '1.0',
            );
        }

        $submission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'workspace_api_key_id' => $apiKey->id,
            'form_type' => $formType,
            'raw_data' => $rawPayload,
            'normalized_data' => $normalized,
            'ip_address' => $ipAddress,
            'user_agent' => $userAgent,
            'gdpr_consent' => $gdprConsent,
        ]);

        $this->lifecycle->handleFormSubmission($contact, $apiKey, $submission);
        $this->attachTagNames($contact, $workspace->id, $tagNames);

        $this->workflows->dispatch(
            (int) $workspace->id,
            'form_submission',
            (int) $contact->id,
            [
                'form_submission_id' => $submission->id,
                'form_type' => $formType,
            ],
        );

        $apiKey->update(['last_used_at' => now()]);

        $result = [
            'ok' => true,
            'contact' => $contact->fresh(),
            'created' => $created,
            'normalized' => $normalized,
            'status' => $created ? 201 : 200,
        ];

        if (! empty($upsert['warning'])) {
            $result['warning'] = $upsert['warning'];
        }

        return $result;
    }

    /**
     * Upsert a contact from a hosted landing page (no API key in the browser).
     *
     * @param  array<string, mixed>  $rawPayload
     * @param  list<int>  $tagIds
     * @return array{
     *   ok: true,
     *   contact: Contact,
     *   created: bool,
     *   normalized: array<string, mixed>,
     *   status: int
     * }|array{
     *   ok: false,
     *   status: int,
     *   body: array<string, mixed>
     * }
     */
    public function ingestLandingPage(
        \App\Models\Workspace $workspace,
        array $rawPayload,
        string $formType,
        string $consentMethod,
        bool $gdprConsent,
        ?string $gdprConsentText,
        ?string $gdprConsentVersion,
        bool $subscribe,
        string $ipAddress,
        ?string $userAgent,
        array $tagIds = [],
    ): array {
        $email = strtolower(trim((string) ($rawPayload['email'] ?? '')));

        if ($workspace->require_gdpr_consent && ! $gdprConsent) {
            return [
                'ok' => false,
                'status' => 400,
                'body' => [
                    'error' => 'GDPR consent is required',
                    'field' => 'gdpr_consent',
                ],
            ];
        }

        $rateLimitCheck = $this->rateLimitService->checkWorkspaceLimits($email, $ipAddress, $workspace->id);

        if (! $rateLimitCheck['allowed']) {
            $this->rateLimitService->logBlock(
                $workspace->id,
                ($rateLimitCheck['reason'] ?? 'unknown') . '_rate_limit',
                $email,
                $rawPayload,
                $ipAddress,
            );

            return [
                'ok' => false,
                'status' => 429,
                'body' => [
                    'error' => 'Rate limit exceeded',
                    'limit_type' => $rateLimitCheck['reason'] ?? 'unknown',
                    'reset_at' => $rateLimitCheck['reset_at'] ?? null,
                    'current' => $rateLimitCheck['current'] ?? null,
                    'allowed' => $rateLimitCheck['limit'] ?? null,
                ],
            ];
        }

        $normalized = $this->normalizer->normalizePayload(
            rawData: $rawPayload,
            fieldMapping: null,
            formType: $formType,
            ipAddress: $ipAddress,
            userAgent: $userAgent,
        );

        $email = $normalized['email'] ?? $email;

        $upsert = $this->upsertInboundContact(
            workspace: $workspace,
            email: $email,
            normalized: $normalized,
            subscribe: $subscribe,
        );

        if (! $upsert['ok']) {
            return $upsert;
        }

        $contact = $upsert['contact'];
        $created = $upsert['created'];

        if ($gdprConsent) {
            $this->gdprService->recordConsent(
                contact: $contact,
                granted: true,
                method: $consentMethod,
                formSource: $formType,
                ipAddress: $ipAddress,
                userAgent: $userAgent,
                consentText: $gdprConsentText,
                consentVersion: $gdprConsentVersion ?? '1.0',
            );
        }

        $submission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'workspace_api_key_id' => null,
            'form_type' => $formType,
            'raw_data' => $rawPayload,
            'normalized_data' => $normalized,
            'ip_address' => $ipAddress,
            'user_agent' => $userAgent,
            'gdpr_consent' => $gdprConsent,
        ]);

        $validTagIds = ContactTag::where('workspace_id', $workspace->id)
            ->whereIn('id', array_filter($tagIds, fn ($id) => is_numeric($id)))
            ->pluck('id')
            ->all();

        if ($validTagIds !== []) {
            $this->tagging->attach($contact, $validTagIds);
        }

        $this->workflows->dispatch(
            (int) $workspace->id,
            'form_submission',
            (int) $contact->id,
            [
                'form_submission_id' => $submission->id,
                'form_type' => $formType,
            ],
        );

        $result = [
            'ok' => true,
            'contact' => $contact->fresh(),
            'created' => $created,
            'normalized' => $normalized,
            'status' => $created ? 201 : 200,
        ];

        if (! empty($upsert['warning'])) {
            $result['warning'] = $upsert['warning'];
        }

        return $result;
    }

    /**
     * @param  array<string, mixed>  $normalized
     * @return array{
     *   ok: true,
     *   contact: Contact,
     *   created: bool,
     *   warning?: string
     * }|array{
     *   ok: false,
     *   status: int,
     *   body: array<string, mixed>
     * }
     */
    private function upsertInboundContact(
        Workspace $workspace,
        string $email,
        array $normalized,
        bool $subscribe,
    ): array {
        $workspace->loadMissing('owner');
        $owner = $workspace->owner;

        $existing = Contact::where('workspace_id', $workspace->id)
            ->where('email', $email)
            ->first();

        $created = $existing === null;

        if ($created && $owner instanceof User) {
            $limitCheck = ContactIntakeGuard::newContactLimitCheck($owner);
            if (! $limitCheck['allowed']) {
                return [
                    'ok' => false,
                    'status' => 402,
                    'body' => [
                        'error' => $limitCheck['message'] ?? 'Contact limit reached',
                        'limit' => $limitCheck['limit'] ?? null,
                        'used' => $limitCheck['used'] ?? null,
                        'plan_name' => $limitCheck['plan_name'] ?? null,
                    ],
                ];
            }
        }

        if ($created && ContactIntakeGuard::isSuppressed($email)) {
            return [
                'ok' => false,
                'status' => 422,
                'body' => [
                    'error' => ContactIntakeGuard::blockedMessage(
                        ContactIntakeGuard::suppressionReason($email)
                    ),
                    'field' => 'email',
                    'reason' => ContactIntakeGuard::suppressionReason($email),
                ],
            ];
        }

        $contactAttributes = array_filter([
            'first_name' => $normalized['first_name'] ?? null,
            'last_name' => $normalized['last_name'] ?? null,
            'phone' => $normalized['phone'] ?? null,
            'notes' => $normalized['notes'] ?? null,
            'date_of_birth' => $normalized['date_of_birth'] ?? null,
            'custom_fields' => $this->mergeCustomFields($existing?->custom_fields, $normalized['custom_fields'] ?? []),
        ], fn ($v) => $v !== null);

        $warning = null;
        if ($subscribe && ! $existing?->subscribed_at) {
            $activation = ContactIntakeGuard::activationAttributes($email, true);
            if ($activation['blocked']) {
                $warning = ContactIntakeGuard::blockedMessage($activation['reason']);
            } else {
                $contactAttributes = array_merge($contactAttributes, $activation['attributes']);
            }
        }

        $contact = Contact::updateOrCreate(
            ['workspace_id' => $workspace->id, 'email' => $email],
            $contactAttributes,
        );

        $out = [
            'ok' => true,
            'contact' => $contact,
            'created' => $created,
        ];

        if ($warning) {
            $out['warning'] = $warning;
        }

        return $out;
    }

    /**
     * Resolve API key from Bearer token or body `api_key`.
     */
    public function authenticateApiKey(?string $bearerToken, mixed $bodyKey): ?WorkspaceApiKey
    {
        $token = $bearerToken ?? (is_string($bodyKey) ? $bodyKey : null);

        if (! $token) {
            return null;
        }

        return WorkspaceApiKey::findByPlainKey($token)?->load(['workspace', 'lifecycleSteps.emailTemplate']);
    }

    /**
     * Coerce Zapier/Shopify tag payloads (string list, JSON-ish list, or array) into tag names.
     *
     * @return list<string>
     */
    public function coerceTagNames(mixed $tags): array
    {
        if ($tags === null || $tags === '') {
            return [];
        }

        if (is_array($tags)) {
            $names = [];
            foreach ($tags as $item) {
                if (is_array($item)) {
                    continue;
                }
                $names = array_merge($names, $this->coerceTagNames((string) $item));
            }

            return $this->limitTagNames($names);
        }

        if (! is_string($tags) && ! is_numeric($tags)) {
            return [];
        }

        $value = trim((string) $tags);
        if ($value === '') {
            return [];
        }

        // Shopify / Python-ish list: "['here']" or "['a', 'b']"
        if (preg_match('/^\[(.*)\]$/s', $value, $m)) {
            $value = $m[1];
        }

        return $this->limitTagNames($this->normalizer->parseTags($value));
    }

    /**
     * @param  list<string>  $names
     */
    private function attachTagNames(Contact $contact, int $workspaceId, array $names): void
    {
        $names = $this->limitTagNames($names);

        if ($names === []) {
            return;
        }

        $tagIds = [];
        foreach ($names as $tagName) {
            $tag = ContactTag::firstOrCreate(
                ['workspace_id' => $workspaceId, 'name' => $tagName],
                ['color' => '#6366f1'],
            );
            $tagIds[] = $tag->id;
        }

        if ($tagIds !== []) {
            $this->tagging->attach($contact, $tagIds);
        }
    }

    /**
     * @param  list<string>  $names
     * @return list<string>
     */
    private function limitTagNames(array $names): array
    {
        $out = [];
        $seen = [];

        foreach ($names as $name) {
            $tag = trim((string) $name);
            if ($tag === '' || mb_strlen($tag) > 100) {
                continue;
            }
            $key = strtolower($tag);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $out[] = $tag;
            if (count($out) >= 20) {
                break;
            }
        }

        return $out;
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
