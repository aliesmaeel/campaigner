<?php

namespace Tests\Concerns;

trait SignsStripeWebhooks
{
    protected function stripeWebhookSecret(): string
    {
        return 'whsec_test_campaigner_secret';
    }

    /**
     * @param  array<string, mixed>  $event
     * @return array{0: string, 1: string} [payload, Stripe-Signature header]
     */
    protected function signedStripeEvent(array $event): array
    {
        $payload = json_encode($event, JSON_THROW_ON_ERROR);
        $secret = $this->stripeWebhookSecret();
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$payload}", $secret);

        config(['services.stripe.webhook_secret' => $secret]);

        return [$payload, "t={$timestamp},v1={$signature}"];
    }

    protected function postStripeWebhook(array $event)
    {
        [$payload, $signature] = $this->signedStripeEvent($event);

        return $this->call(
            'POST',
            '/api/stripe/webhook',
            [],
            [],
            [],
            [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_Stripe-Signature' => $signature,
            ],
            $payload,
        );
    }
}
