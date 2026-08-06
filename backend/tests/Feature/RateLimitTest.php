<?php

namespace Tests\Feature;

use App\Models\WorkspaceApiKey;
use App\Services\RateLimitService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class RateLimitTest extends TestCase
{
    use RefreshDatabase;

    public function test_form_submission_email_limit_returns_429(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Form');

        $payload = [
            'email' => 'repeat@example.com',
            'form_type' => 'newsletter',
            'gdpr_consent' => true,
        ];
        $headers = ['Authorization' => 'Bearer '.$generated['plain_key']];

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/form-submissions', $payload, $headers)->assertCreated();
        }

        $this->postJson('/api/form-submissions', $payload, $headers)
            ->assertStatus(429);
    }

    public function test_api_key_daily_limit_returns_429(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Limited', [
            'rate_limit_daily' => 1,
        ]);

        $headers = ['Authorization' => 'Bearer '.$generated['plain_key']];

        $this->postJson('/api/contacts', [
            'email' => 'first@example.com',
            'gdpr_consent' => true,
        ], $headers)->assertCreated();

        $this->postJson('/api/contacts', [
            'email' => 'second@example.com',
            'gdpr_consent' => true,
        ], $headers)->assertStatus(429);
    }

    public function test_form_middleware_returns_429_when_ip_bucket_exhausted(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Form');

        $key = 'form-submit:127.0.0.1';
        RateLimiter::clear($key);
        // Middleware allows 500 hits / 60s — seed just under the ceiling then exceed.
        for ($i = 0; $i < 500; $i++) {
            RateLimiter::hit($key, 60);
        }

        $this->postJson('/api/form-submissions', [
            'email' => 'middleware@example.com',
            'form_type' => 'newsletter',
            'gdpr_consent' => true,
        ], [
            'Authorization' => 'Bearer '.$generated['plain_key'],
        ])->assertStatus(429);
    }

    public function test_rate_limit_service_blocks_after_email_cap(): void
    {
        Cache::flush();
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Key', [
            'rate_limit_daily' => 1000,
        ]);
        $service = app(RateLimitService::class);

        for ($i = 0; $i < 5; $i++) {
            $result = $service->checkLimits('cap@example.com', '10.0.0.1', $generated['model']);
            $this->assertTrue($result['allowed']);
        }

        $blocked = $service->checkLimits('cap@example.com', '10.0.0.1', $generated['model']);
        $this->assertFalse($blocked['allowed']);
        $this->assertSame('email', $blocked['reason']);
    }
}
