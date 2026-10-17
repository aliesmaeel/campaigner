<?php

namespace Tests\Feature;

use App\Models\ContactTag;
use App\Models\EmailSend;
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

    public function test_can_create_did_not_receive_campaign_segment(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'Not on last send',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        [
                            'type' => 'campaign_received',
                            'campaign_id' => $campaign->id,
                            'operator' => 'did_not',
                        ],
                    ],
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('rules.conditions.0.operator', 'did_not');
    }

    public function test_legacy_campaign_received_defaults_to_did(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'Recipients',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        [
                            'type' => 'campaign_received',
                            'campaign_id' => $campaign->id,
                        ],
                    ],
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('rules.conditions.0.operator', 'did');
    }

    public function test_rejects_invalid_campaign_received_operator(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments", [
                'name' => 'Bad operator',
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        [
                            'type' => 'campaign_received',
                            'campaign_id' => $campaign->id,
                            'operator' => 'never',
                        ],
                    ],
                ],
            ])
            ->assertStatus(422);
    }

    public function test_preview_count_excludes_contacts_who_received_the_campaign(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);
        $received = $this->makeContact($workspace, ['email' => 'got-it@example.com']);
        $this->makeContact($workspace, ['email' => 'missed@example.com']);
        $failed = $this->makeContact($workspace, ['email' => 'failed@example.com']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $received->id,
            'email' => $received->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'sent_at' => now(),
        ]);
        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $failed->id,
            'email' => $failed->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'failed',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/segments/preview-count", [
                'rules' => [
                    'match' => 'all',
                    'conditions' => [
                        [
                            'type' => 'campaign_received',
                            'campaign_id' => $campaign->id,
                            'operator' => 'did_not',
                        ],
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('recipients', 2);
    }
}
