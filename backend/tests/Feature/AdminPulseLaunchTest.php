<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class AdminPulseLaunchTest extends TestCase
{
    use RefreshDatabase;

    public function test_non_admin_cannot_request_pulse_launch(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);

        $this->actingAsUser($user)
            ->postJson('/api/admin/pulse-launch')
            ->assertForbidden();
    }

    public function test_super_admin_receives_pulse_launch_url(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $response = $this->actingAsUser($admin)
            ->postJson('/api/admin/pulse-launch')
            ->assertOk()
            ->assertJsonStructure(['url']);

        $url = $response->json('url');
        $this->assertStringContainsString('/admin/pulse-launch?launch=', $url);
    }

    public function test_invalid_pulse_launch_token_returns_403(): void
    {
        $this->get('/admin/pulse-launch?launch=not-a-real-token')
            ->assertForbidden();
    }

    public function test_valid_pulse_launch_token_logs_in_and_redirects(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $token = 'pulse-test-token-'.uniqid();
        Cache::put("pulse_launch:{$token}", $admin->id, now()->addMinutes(2));

        $this->get("/admin/pulse-launch?launch={$token}")
            ->assertRedirect('/pulse');

        $this->assertAuthenticatedAs($admin, 'web');
        $this->assertNull(Cache::get("pulse_launch:{$token}"));
    }
}
