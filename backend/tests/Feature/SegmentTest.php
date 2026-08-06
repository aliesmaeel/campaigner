<?php

namespace Tests\Feature;

use App\Models\ContactTag;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SegmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_create_segment_with_subscribed_rule(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'Recent subs',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        ['type' => 'subscribed', 'within_days' => 30],
                    ],
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Recent subs');
    }

    public function test_can_create_segment_with_tag_rule(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111827',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'VIP audience',
                'rules' => [
                    'match' => 'any',
                    'conditions' => [
                        [
                            'type' => 'tag',
                            'operator' => 'has_any',
                            'tag_ids' => [$tag->id],
                        ],
                    ],
                ],
            ])
            ->assertCreated();
    }

    public function test_rejects_invalid_rules(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'Bad',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [],
                ],
            ])
            ->assertStatus(422);
    }

    public function test_lists_only_workspace_segments(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['user' => $userB, 'workspace' => $wsB] = $this->createUserWithWorkspace();

        $this->actingAsUser($userA)
            ->postJson("/api/workspaces/{$wsA->id}/segments", [
                'name' => 'A only',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        ['type' => 'subscribed', 'within_days' => 7],
                    ],
                ],
            ])
            ->assertCreated();

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsB->id}/segments")
            ->assertOk()
            ->assertJsonCount(0);
    }
}
