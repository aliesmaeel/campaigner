<?php

namespace Tests\Feature;

use App\Models\Newsletter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NewsletterTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_newsletter(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters", [
                'name' => 'Weekly Digest',
                'subject' => 'This week',
                'from_name' => 'Digest',
                'from_email' => 'digest@example.com',
                'content_html' => '<p>Hello</p>',
                'frequency' => 'weekly',
                'day_of_week' => 1,
                'send_time' => '09:00',
                'timezone' => 'UTC',
                'status' => 'paused',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Weekly Digest');
    }

    public function test_send_now_requires_verified_ses(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $newsletter = Newsletter::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'NL',
            'subject' => 'Sub',
            'from_name' => 'NL',
            'from_email' => 'nl@example.com',
            'content_html' => '<p>Hi</p>',
            'audience_type' => 'all',
            'frequency' => 'weekly',
            'day_of_week' => 1,
            'send_time' => '09:00',
            'timezone' => 'UTC',
            'status' => 'active',
            'runs_count' => 0,
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/send-now")
            ->assertStatus(422)
            ->assertJsonFragment(['ses_not_verified' => true]);
    }

    public function test_lists_newsletters_for_workspace(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        Newsletter::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'NL',
            'subject' => 'Sub',
            'from_name' => 'NL',
            'from_email' => 'nl@example.com',
            'audience_type' => 'all',
            'frequency' => 'monthly',
            'day_of_month' => 1,
            'send_time' => '10:00',
            'timezone' => 'UTC',
            'status' => 'paused',
            'runs_count' => 0,
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/newsletters")
            ->assertOk()
            ->assertJsonPath('total', 1);
    }
}
