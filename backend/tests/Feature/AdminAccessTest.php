<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_non_admin_cannot_list_workspaces(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);

        $this->actingAsUser($user)
            ->getJson('/api/admin/workspaces')
            ->assertForbidden();
    }

    public function test_super_admin_can_list_workspaces(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $this->createUserWithWorkspace(workspaceName: 'Admin Visible');

        $this->actingAsUser($admin)
            ->getJson('/api/admin/workspaces')
            ->assertOk();
    }

    public function test_super_admin_can_list_users(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAsUser($admin)
            ->getJson('/api/admin/users')
            ->assertOk();
    }

    public function test_unauthenticated_admin_routes_are_401(): void
    {
        $this->getJson('/api/admin/workspaces')->assertUnauthorized();
    }
}
