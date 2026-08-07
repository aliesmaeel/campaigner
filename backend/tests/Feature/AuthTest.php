<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_signup_creates_unverified_user(): void
    {
        $this->postJson('/api/auth/signup', [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
        ])
            ->assertOk()
            ->assertJsonPath('user.email', 'ada@example.com');

        $this->assertDatabaseHas('users', ['email' => 'ada@example.com']);
        $this->assertNull(User::where('email', 'ada@example.com')->first()->email_verified_at);
    }

    public function test_login_requires_verified_email(): void
    {
        User::factory()->unverified()->create([
            'email' => 'unverified@example.com',
            'password' => Hash::make('password123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'unverified@example.com',
            'password' => 'password123',
        ])
            ->assertForbidden()
            ->assertJsonFragment(['needs_verification' => true]);
    }

    public function test_login_returns_token_for_verified_user(): void
    {
        User::factory()->create([
            'email' => 'verified@example.com',
            'password' => Hash::make('password123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'verified@example.com',
            'password' => 'password123',
        ])
            ->assertOk()
            ->assertJsonStructure(['token', 'user']);
    }

    public function test_me_requires_auth(): void
    {
        $this->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_me_returns_current_user(): void
    {
        $user = User::factory()->create();

        $this->actingAsUser($user)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('id', $user->id);
    }

    public function test_end_monitoring_session_clears_web_guard(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAs($admin, 'web');
        $this->assertAuthenticatedAs($admin, 'web');

        $this->getJson('/admin/queue/end-monitoring-session')
            ->assertOk()
            ->assertJsonFragment(['message' => 'Monitoring session ended']);

        $this->assertGuest('web');
    }

    public function test_api_logout_deletes_token(): void
    {
        $user = User::factory()->create();
        $plain = $user->createToken('auth_token')->plainTextToken;

        $this->assertDatabaseCount('personal_access_tokens', 1);

        $this->withHeader('Authorization', 'Bearer '.$plain)
            ->postJson('/api/auth/logout')
            ->assertOk();

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }
}
