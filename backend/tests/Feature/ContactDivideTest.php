<?php

namespace Tests\Feature;

use App\Jobs\ProcessContactDivide;
use App\Models\ContactDivide;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class ContactDivideTest extends TestCase
{
    use RefreshDatabase;

    public function test_preview_returns_segment_sizes(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        foreach (range(1, 5) as $i) {
            $this->makeContact($workspace, ['email' => "c{$i}@example.com"]);
        }

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/contacts/divide/preview?segments=2")
            ->assertOk()
            ->assertJsonPath('total_contacts', 5)
            ->assertJsonPath('segments', 2)
            ->assertJsonPath('per_segment', [3, 2]);
    }

    public function test_preview_requires_valid_segments(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/contacts/divide/preview?segments=1")
            ->assertStatus(422);
    }

    public function test_store_queues_divide_job(): void
    {
        Bus::fake([ProcessContactDivide::class]);

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/contacts/divide", [
                'segments' => 2,
                'tag_prefix' => 'Cohort',
            ])
            ->assertCreated()
            ->assertJsonPath('divide.status', 'queued');

        Bus::assertDispatched(ProcessContactDivide::class);
        $this->assertSame(1, ContactDivide::where('workspace_id', $workspace->id)->count());
    }

    public function test_store_rejects_empty_workspace(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/contacts/divide", [
                'segments' => 2,
                'tag_prefix' => 'Cohort',
            ])
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'This workspace has no contacts to divide.']);
    }

    public function test_store_rejects_overlapping_divide(): void
    {
        Bus::fake([ProcessContactDivide::class]);

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace);

        ContactDivide::create([
            'workspace_id' => $workspace->id,
            'segments' => 2,
            'tag_prefix' => 'Existing',
            'status' => 'processing',
            'total_contacts' => 1,
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/contacts/divide", [
                'segments' => 3,
                'tag_prefix' => 'New',
            ])
            ->assertStatus(422);
    }
}
