<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContactCrudTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_and_list_contacts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/contacts", [
                'email' => 'new@example.com',
                'first_name' => 'New',
                'last_name' => 'Contact',
            ])
            ->assertCreated()
            ->assertJsonPath('email', 'new@example.com');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/contacts")
            ->assertOk()
            ->assertJsonPath('total', 1);
    }

    public function test_cannot_access_contacts_in_other_workspace(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['user' => $userB, 'workspace' => $wsB] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($wsA, ['email' => 'secret@example.com']);

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsA->id}/contacts/{$contact->id}")
            ->assertForbidden();

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsB->id}/contacts")
            ->assertOk()
            ->assertJsonPath('total', 0);
    }

    public function test_unsubscribe_deactivates_contact(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/contacts/{$contact->id}/unsubscribe")
            ->assertOk();

        $contact->refresh();
        $this->assertFalse((bool) $contact->is_active);
        $this->assertNotNull($contact->unsubscribed_at);
    }

    public function test_member_without_write_cannot_create_contact(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/contacts", [
                'email' => 'denied@example.com',
            ])
            ->assertForbidden();
    }

    public function test_member_with_write_can_create_contact(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember(
            $workspace,
            'member',
            $this->memberPermissions([Permissions::CONTACTS_WRITE]),
        );

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/contacts", [
                'email' => 'allowed@example.com',
            ])
            ->assertCreated();
    }
}
