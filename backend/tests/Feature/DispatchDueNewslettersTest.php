<?php

namespace Tests\Feature;

use App\Jobs\SendCampaign;
use App\Models\Contact;
use App\Models\Newsletter;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class DispatchDueNewslettersTest extends TestCase
{
    use RefreshDatabase;

    private function makeWorkspace(bool $verified = true): Workspace
    {
        $owner = User::factory()->create([
            'ses_domain'   => 'example.com',
            'ses_verified' => $verified,
        ]);

        return Workspace::create([
            'name'     => 'Test WS',
            'slug'     => 'ws-' . uniqid(),
            'owner_id' => $owner->id,
        ]);
    }

    private function addSubscribedContact(Workspace $workspace): Contact
    {
        return Contact::create([
            'workspace_id'  => $workspace->id,
            'email'         => 'subscriber-' . uniqid() . '@example.net',
            'first_name'    => 'Sub',
            'last_name'     => 'Scriber',
            'is_active'     => true,
            'subscribed_at' => now(),
        ]);
    }

    private function makeNewsletter(Workspace $workspace, array $overrides = []): Newsletter
    {
        return Newsletter::create(array_merge([
            'workspace_id' => $workspace->id,
            'user_id'      => $workspace->owner_id,
            'name'         => 'Weekly Digest',
            'subject'      => 'Hello {{name}}',
            'from_name'    => 'News Team',
            'from_email'   => 'news@example.com',
            'content_html' => '<p>Hi {{name}}</p>',
            'audience_type' => 'all',
            'frequency'    => 'weekly',
            'day_of_week'  => 1,
            'send_time'    => '09:00',
            'timezone'     => 'UTC',
            'status'       => 'active',
            'next_run_at'  => now()->subMinute(),
            'runs_count'   => 0,
        ], $overrides));
    }

    public function test_due_newsletter_materializes_campaign_and_dispatches_send(): void
    {
        Queue::fake();

        $workspace = $this->makeWorkspace();
        $this->addSubscribedContact($workspace);
        $newsletter = $this->makeNewsletter($workspace);

        $this->artisan('newsletters:dispatch-due')->assertExitCode(0);

        Queue::assertPushed(SendCampaign::class);
        $this->assertDatabaseHas('campaigns', ['workspace_id' => $workspace->id]);

        $newsletter->refresh();
        $this->assertSame(1, $newsletter->runs_count);
        $this->assertTrue($newsletter->next_run_at->isFuture());
    }

    public function test_paused_newsletter_is_skipped(): void
    {
        Queue::fake();

        $workspace = $this->makeWorkspace();
        $this->addSubscribedContact($workspace);
        $this->makeNewsletter($workspace, ['status' => 'paused']);

        $this->artisan('newsletters:dispatch-due')->assertExitCode(0);

        Queue::assertNothingPushed();
        $this->assertDatabaseCount('campaigns', 0);
    }

    public function test_blocked_newsletter_advances_without_sending(): void
    {
        Queue::fake();

        // SES not verified -> guard blocks sending.
        $workspace = $this->makeWorkspace(verified: false);
        $this->addSubscribedContact($workspace);
        $newsletter = $this->makeNewsletter($workspace);

        $this->artisan('newsletters:dispatch-due')->assertExitCode(0);

        Queue::assertNothingPushed();
        $this->assertDatabaseCount('campaigns', 0);

        $newsletter->refresh();
        $this->assertSame(0, $newsletter->runs_count);
        $this->assertTrue($newsletter->next_run_at->isFuture());
    }

    public function test_newsletter_with_future_run_is_not_processed(): void
    {
        Queue::fake();

        $workspace = $this->makeWorkspace();
        $this->addSubscribedContact($workspace);
        $this->makeNewsletter($workspace, ['next_run_at' => now()->addDay()]);

        $this->artisan('newsletters:dispatch-due')->assertExitCode(0);

        Queue::assertNothingPushed();
    }
}
