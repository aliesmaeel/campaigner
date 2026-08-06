<?php

namespace Tests\Feature;

use App\Models\ContactTag;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContactTagTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_list_and_delete_tag(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/tags", [
                'name' => 'VIP',
                'color' => '#111827',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'VIP');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/tags")
            ->assertOk()
            ->assertJsonCount(1);

        $tagId = ContactTag::where('workspace_id', $workspace->id)->value('id');

        $this->actingAsUser($user)
            ->deleteJson("/api/workspaces/{$workspace->id}/tags/{$tagId}")
            ->assertOk();

        $this->assertDatabaseMissing('contact_tags', ['id' => $tagId]);
    }

    public function test_cannot_delete_tag_assigned_to_contacts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Used',
            'color' => '#000000',
        ]);
        $contact = $this->makeContact($workspace);
        $contact->tags()->attach($tag->id);

        $this->actingAsUser($user)
            ->deleteJson("/api/workspaces/{$workspace->id}/tags/{$tag->id}")
            ->assertStatus(422);
    }

    public function test_rejects_duplicate_tag_name_in_workspace(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111827',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/tags", ['name' => 'VIP'])
            ->assertStatus(422);
    }

    public function test_workspace_isolation(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['user' => $userB, 'workspace' => $wsB] = $this->createUserWithWorkspace();

        ContactTag::create([
            'workspace_id' => $wsA->id,
            'name' => 'Secret',
            'color' => '#111827',
        ]);

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsA->id}/tags")
            ->assertForbidden();

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsB->id}/tags")
            ->assertOk()
            ->assertJsonCount(0);
    }

    public function test_member_without_write_cannot_create_tag(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/tags", ['name' => 'Nope'])
            ->assertForbidden();
    }

    public function test_member_with_write_can_create_tag(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember(
            $workspace,
            'member',
            $this->memberPermissions([Permissions::TAGS_WRITE]),
        );

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/tags", ['name' => 'Allowed'])
            ->assertCreated();
    }
}
