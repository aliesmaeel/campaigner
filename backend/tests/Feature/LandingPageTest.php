<?php

namespace Tests\Feature;

use App\Models\Contact;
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

    public function test_unpublish_returns_page_to_draft(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/unpublish")
            ->assertOk()
            ->assertJsonPath('status', 'draft');
    }

    public function test_public_submit_creates_contact(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $workspace->update(['require_gdpr_consent' => false]);

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'join',
                'name' => 'Signup',
            ])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
            'first_name' => 'Lead',
            'gdpr_consent' => true,
        ])
            ->assertSuccessful()
            ->assertJsonPath('success', true);

        $this->assertTrue(
            Contact::where('workspace_id', $workspace->id)
                ->where('email', 'lead@example.com')
                ->exists()
        );
    }

    public function test_public_submit_rejects_unpublished_page(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
        ])
            ->assertNotFound();
    }

    public function test_public_submit_requires_gdpr_when_workspace_demands_it(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $workspace->update(['require_gdpr_consent' => true]);

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
            'gdpr_consent' => false,
        ])
            ->assertStatus(400)
            ->assertJsonFragment(['error' => 'GDPR consent is required']);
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
