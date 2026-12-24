<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\ContactTag;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ReportRecipientTagsTest extends TestCase
{
    use RefreshDatabase;

    public function test_open_list_and_csv_include_recipient_tags_when_present(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Launch',
            'subject' => 'Hello',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 2,
            'sent_count' => 2,
            'sent_at' => now(),
        ]);

        $tagged = $this->makeContact($workspace, [
            'email' => 'vip@example.com',
            'first_name' => 'Vip',
            'last_name' => 'Reader',
        ]);
        $untagged = $this->makeContact($workspace, [
            'email' => 'plain@example.com',
            'first_name' => 'Plain',
        ]);

        $vip = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111827',
        ]);
        $customers = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Customers',
            'color' => '#2563eb',
        ]);
        $tagged->tags()->attach([$vip->id, $customers->id]);

        foreach ([$tagged, $untagged] as $contact) {
            EmailSend::create([
                'sendable_type' => 'campaign',
                'sendable_id' => $campaign->id,
                'workspace_id' => $workspace->id,
                'contact_id' => $contact->id,
                'email' => $contact->email,
                'status' => 'sent',
                'sent_at' => now(),
            ]);
            EmailEngagementEvent::create([
                'workspace_id' => $workspace->id,
                'contact_id' => $contact->id,
                'email' => $contact->email,
                'event_type' => 'open',
                'sendable_type' => 'campaign',
                'sendable_id' => $campaign->id,
                'occurred_at' => now(),
            ]);
        }

        $list = $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/recipients?type=opens")
            ->assertOk()
            ->assertJsonPath('total', 2)
            ->json('data');

        $byEmail = collect($list)->keyBy('email');
        $this->assertSame(['Customers', 'VIP'], collect($byEmail['vip@example.com']['tags'])->pluck('name')->all());
        $this->assertSame([], $byEmail['plain@example.com']['tags']);

        $csv = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/export?type=opens")
            ->assertOk()
            ->streamedContent();

        $this->assertStringContainsString('email,first_name,last_name,tags,opens,first_opened_at,last_opened_at', $csv);
        $this->assertStringContainsString('vip@example.com,Vip,Reader,"Customers, VIP"', $csv);
        $this->assertMatchesRegularExpression('/plain@example\.com,Plain,[^,\n]*,,1,/', $csv);
    }

    public function test_failed_recipient_list_includes_tags(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Launch',
            'subject' => 'Hello',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 1,
            'sent_count' => 0,
            'sent_at' => now(),
        ]);

        $contact = $this->makeContact($workspace, ['email' => 'bad@example.com']);
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Bounced list',
            'color' => '#ef4444',
        ]);
        $contact->tags()->attach($tag->id);

        EmailSend::create([
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'status' => 'failed',
            'error' => 'SES rejected',
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/delivery-problems?type=failed")
            ->assertOk()
            ->assertJsonPath('data.0.email', 'bad@example.com')
            ->assertJsonPath('data.0.tags.0.name', 'Bounced list');
    }
}
