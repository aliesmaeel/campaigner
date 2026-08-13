<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\PurchaseEvent;
use App\Models\WorkspaceApiKey;
use App\Support\ContactIntakeGuard;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class PurchaseIngestService
{
    public function __construct(
        private InboundContactService $inbound,
        private PurchaseAttributionService $attribution,
    ) {}

    public function authenticateApiKey(?string $bearerToken, mixed $bodyKey): ?WorkspaceApiKey
    {
        return $this->inbound->authenticateApiKey($bearerToken, $bodyKey);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{ok: bool, status: int, body: array<string, mixed>}
     */
    public function ingest(WorkspaceApiKey $apiKey, array $payload): array
    {
        $workspace = $apiKey->workspace;
        $email = strtolower(trim((string) ($payload['email'] ?? '')));

        if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw ValidationException::withMessages([
                'email' => ['A valid email is required.'],
            ]);
        }

        $amountCents = $this->resolveAmountCents($payload);
        $currency = strtoupper(trim((string) ($payload['currency'] ?? 'USD')));
        if (! preg_match('/^[A-Z]{3}$/', $currency)) {
            throw ValidationException::withMessages([
                'currency' => ['Currency must be a 3-letter ISO code.'],
            ]);
        }

        $orderId = isset($payload['order_id']) ? trim((string) $payload['order_id']) : null;
        if ($orderId === '') {
            $orderId = null;
        }

        if ($orderId !== null) {
            $existing = PurchaseEvent::query()
                ->where('workspace_id', $workspace->id)
                ->where('order_id', $orderId)
                ->first();

            if ($existing) {
                return [
                    'ok'     => true,
                    'status' => 200,
                    'body'   => $this->responseBody($existing, created: false),
                ];
            }
        }

        $occurredAt = ! empty($payload['occurred_at'])
            ? Carbon::parse($payload['occurred_at'])
            : now();

        $source = trim((string) ($payload['source'] ?? 'zapier'));
        if ($source === '' || strlen($source) > 50) {
            $source = 'zapier';
        }

        $existing = Contact::where('workspace_id', $workspace->id)
            ->where('email', $email)
            ->first();

        if (! $existing) {
            $workspace->loadMissing('owner');
            $owner = $workspace->owner;
            if ($owner) {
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

            if (ContactIntakeGuard::isSuppressed($email)) {
                $contact = Contact::create([
                    'workspace_id' => $workspace->id,
                    'email' => $email,
                    'is_active' => false,
                    'subscribed_at' => null,
                ]);
            } else {
                $contact = Contact::create([
                    'workspace_id' => $workspace->id,
                    'email' => $email,
                    'is_active' => true,
                    'subscribed_at' => now(),
                ]);
            }
        } else {
            $contact = $existing;
        }

        $attr = $this->attribution->attributeCampaignClick(
            (int) $workspace->id,
            (int) $contact->id,
            $email,
            $occurredAt,
        );

        $purchase = PurchaseEvent::create([
            'workspace_id'               => $workspace->id,
            'contact_id'                 => $contact->id,
            'email'                      => $email,
            'amount_cents'               => $amountCents,
            'currency'                   => $currency,
            'order_id'                   => $orderId,
            'occurred_at'                => $occurredAt,
            'source'                     => $source,
            'workspace_api_key_id'       => $apiKey->id,
            'attributed_campaign_id'     => $attr['campaign_id'] ?? null,
            'attributed_click_event_id'  => $attr['click_event_id'] ?? null,
            'raw_data'                   => $payload,
        ]);

        return [
            'ok'     => true,
            'status' => 201,
            'body'   => $this->responseBody($purchase, created: true),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function resolveAmountCents(array $payload): int
    {
        if (array_key_exists('amount_cents', $payload) && $payload['amount_cents'] !== null && $payload['amount_cents'] !== '') {
            if (! is_numeric($payload['amount_cents'])) {
                throw ValidationException::withMessages([
                    'amount_cents' => ['amount_cents must be an integer.'],
                ]);
            }
            $cents = (int) $payload['amount_cents'];
            if ($cents < 0) {
                throw ValidationException::withMessages([
                    'amount_cents' => ['amount_cents must be zero or greater.'],
                ]);
            }

            return $cents;
        }

        if (! array_key_exists('amount', $payload) || $payload['amount'] === null || $payload['amount'] === '') {
            throw ValidationException::withMessages([
                'amount' => ['Provide amount (major units) or amount_cents.'],
            ]);
        }

        if (! is_numeric($payload['amount'])) {
            throw ValidationException::withMessages([
                'amount' => ['amount must be a number.'],
            ]);
        }

        $cents = (int) round(((float) $payload['amount']) * 100);
        if ($cents < 0) {
            throw ValidationException::withMessages([
                'amount' => ['amount must be zero or greater.'],
            ]);
        }

        return $cents;
    }

    /**
     * @return array<string, mixed>
     */
    private function responseBody(PurchaseEvent $purchase, bool $created): array
    {
        return [
            'success'                 => true,
            'created'                 => $created,
            'purchase_id'             => $purchase->id,
            'contact_id'              => $purchase->contact_id,
            'attributed_campaign_id'  => $purchase->attributed_campaign_id,
            'amount_cents'            => $purchase->amount_cents,
            'currency'                => $purchase->currency,
            'order_id'                => $purchase->order_id,
        ];
    }
}
