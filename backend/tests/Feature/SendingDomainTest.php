<?php

namespace Tests\Feature;

use App\Services\SesDomainVerificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SendingDomainTest extends TestCase
{
    use RefreshDatabase;

    public function test_show_requires_auth(): void
    {
        $this->getJson('/api/sending-domain')->assertUnauthorized();
    }

    public function test_owner_can_read_empty_status(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson('/api/sending-domain')
            ->assertOk()
            ->assertJsonPath('domain', null)
            ->assertJsonPath('verified', false)
            ->assertJsonPath('verification_status', 'not_started');
    }

    public function test_store_starts_verification_via_ses_service(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->mock(SesDomainVerificationService::class, function ($mock) {
            $mock->shouldReceive('startVerification')
                ->once()
                ->andReturnUsing(function ($user, string $domain) {
                    $user->forceFill([
                        'ses_domain' => $domain,
                        'ses_verified' => false,
                    ])->save();

                    return [
                        'domain' => $domain,
                        'verified' => false,
                        'verification_status' => 'Pending',
                        'dns_records' => [
                            ['type' => 'TXT', 'name' => '_amazonses.mail.example.com', 'value' => 'token'],
                        ],
                        'dns_checks' => [],
                        'ses_sender_email' => null,
                        'ses_sender_name' => null,
                    ];
                });
        });

        $this->actingAsUser($user)
            ->postJson('/api/sending-domain', ['domain' => 'mail.example.com'])
            ->assertCreated()
            ->assertJsonPath('domain', 'mail.example.com')
            ->assertJsonPath('verified', false);

        $this->assertSame('mail.example.com', $user->fresh()->ses_domain);
    }

    public function test_store_rejects_invalid_domain(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson('/api/sending-domain', ['domain' => 'not a domain'])
            ->assertStatus(422);
    }

    public function test_update_sender_must_match_domain(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill([
            'ses_domain' => 'example.com',
            'ses_verified' => true,
        ])->save();

        $this->mock(SesDomainVerificationService::class);

        $this->actingAsUser($user)
            ->putJson('/api/sending-domain/sender', [
                'ses_sender_email' => 'hello@other.com',
            ])
            ->assertStatus(422);
    }

    public function test_update_sender_succeeds_for_matching_domain(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill([
            'ses_domain' => 'example.com',
            'ses_verified' => true,
        ])->save();

        $this->mock(SesDomainVerificationService::class, function ($mock) {
            $mock->shouldReceive('statusForUser')
                ->once()
                ->andReturn([
                    'domain' => 'example.com',
                    'verified' => true,
                    'verification_status' => 'Success',
                    'dns_records' => [],
                    'dns_checks' => [],
                    'ses_sender_email' => 'hello@example.com',
                    'ses_sender_name' => 'Hello',
                ]);
        });

        $this->actingAsUser($user)
            ->putJson('/api/sending-domain/sender', [
                'ses_sender_email' => 'hello@example.com',
                'ses_sender_name' => 'Hello',
            ])
            ->assertOk()
            ->assertJsonPath('ses_sender_email', 'hello@example.com');

        $this->assertSame('hello@example.com', $user->fresh()->ses_sender_email);
    }
}
