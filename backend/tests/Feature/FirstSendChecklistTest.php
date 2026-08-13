<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Support\FirstSendChecklist;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FirstSendChecklistTest extends TestCase
{
    use RefreshDatabase;

    public function test_checklist_progress_and_dismiss(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $payload = FirstSendChecklist::for($user, $workspace->id);
        $this->assertTrue($payload['visible']);
        $this->assertTrue(collect($payload['steps'])->firstWhere('id', 'workspace')['done']);
        $this->assertFalse(collect($payload['steps'])->firstWhere('id', 'domain')['done']);
        $this->assertFalse(collect($payload['steps'])->firstWhere('id', 'contacts')['done']);

        $this->enableSending($user);
        $this->makeContact($workspace, ['email' => 'a@example.com']);
        Campaign::factory()->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => true,
            'status' => 'sent',
        ]);
        Campaign::factory()->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => false,
            'status' => 'sent',
        ]);

        $user->refresh();
        $done = FirstSendChecklist::for($user, $workspace->id);
        $this->assertTrue($done['complete']);
        $this->assertFalse($done['visible']);
    }

    public function test_http_show_and_dismiss(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson('/api/onboarding/first-send?workspace_id='.$workspace->id)
            ->assertOk()
            ->assertJsonPath('visible', true)
            ->assertJsonPath('dismissed', false);

        $this->actingAsUser($user)
            ->postJson('/api/onboarding/first-send/dismiss')
            ->assertOk()
            ->assertJsonPath('dismissed', true)
            ->assertJsonPath('visible', false);

        $this->assertNotEmpty($user->fresh()->ui_preferences['first_send_checklist']['dismissed_at'] ?? null);
    }
}
