<?php

namespace Tests\Feature;

use App\Models\LandingPage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LandingPageTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_landing_page(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'join',
                'name' => 'Join us',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Join us')
            ->assertJsonPath('status', 'draft');
    }

    public function test_publish_makes_page_live(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $create = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'waitlist',
            ])
            ->assertCreated();

        $pageId = $create->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $this->assertSame('published', LandingPage::find($pageId)->status);
    }

    public function test_non_member_cannot_list_pages(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $stranger = \App\Models\User::factory()->create();

        $this->actingAsUser($stranger)
            ->getJson("/api/workspaces/{$workspace->id}/landing-pages")
            ->assertForbidden();
    }
}
