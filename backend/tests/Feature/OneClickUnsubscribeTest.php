<?php

namespace Tests\Feature;

use App\Jobs\SendBlastChunk;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSuppression;
use App\Support\OneClickUnsubscribe;
use App\Support\SesSendPacer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Mockery;
use Tests\TestCase;

class OneClickUnsubscribeTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

    public function test_get_signed_link_unsubscribes_and_shows_page(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'reader@example.com']);
        $campaign = $this->makeCampaign($workspace, $workspace->owner);

        $url = OneClickUnsubscribe::urlForSendable($campaign, $contact);

        $this->get($url)
            ->assertOk()
            ->assertSee('unsubscribed', false);

        $this->assertNotNull($contact->fresh()->unsubscribed_at);
        $this->assertTrue(EmailSuppression::isSuppressed($contact->email));
        $this->assertSame('link', EmailEngagementEvent::where('event_type', 'unsubscribe')->first()?->meta['source'] ?? null);
    }

    public function test_post_one_click_unsubscribes_without_html(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'oneclick@example.com']);
        $campaign = $this->makeCampaign($workspace, $workspace->owner);

        $url = OneClickUnsubscribe::urlForSendable($campaign, $contact);

        $this->post($url, ['List-Unsubscribe' => 'One-Click'])
            ->assertOk()
            ->assertContent('');

        $contact->refresh();
        $this->assertNotNull($contact->unsubscribed_at);
        $this->assertFalse($contact->is_active);
        $this->assertTrue(EmailSuppression::isSuppressed($contact->email));
        $this->assertSame('one_click', EmailEngagementEvent::where('event_type', 'unsubscribe')->first()?->meta['source'] ?? null);
    }

    public function test_post_without_signature_is_rejected(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $workspace->owner);

        $this->post("/api/unsubscribe/{$contact->id}/{$campaign->id}", [
            'List-Unsubscribe' => 'One-Click',
        ])->assertForbidden();

        $this->assertNull($contact->fresh()->unsubscribed_at);
    }

    public function test_post_without_form_body_still_unsubscribes(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'lenient@example.com']);
        $campaign = $this->makeCampaign($workspace, $workspace->owner);

        $this->post(OneClickUnsubscribe::urlForSendable($campaign, $contact))->assertOk();
        $this->assertNotNull($contact->fresh()->unsubscribed_at);
    }

    public function test_post_test_email_route_suppresses_address(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $workspace->owner, ['is_test' => true]);
        $contact = $this->makeContact($workspace, ['email' => 'preview@example.com']);

        $this->post(OneClickUnsubscribe::urlForSendable($campaign, $contact), [
            'List-Unsubscribe' => 'One-Click',
        ])->assertOk();

        $this->assertTrue(EmailSuppression::isSuppressed('preview@example.com'));
        $this->assertNotNull($contact->fresh()->unsubscribed_at);
    }

    public function test_post_contact_route_unsubscribes(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'workflow@example.com']);

        $this->post(OneClickUnsubscribe::urlForContact($contact), [
            'List-Unsubscribe' => 'One-Click',
        ])->assertOk();

        $this->assertNotNull($contact->fresh()->unsubscribed_at);
        $this->assertTrue(EmailSuppression::isSuppressed($contact->email));
    }

    public function test_deleted_campaign_link_is_not_found(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'orphan@example.com']);
        $campaign = $this->makeCampaign($workspace, $workspace->owner);
        $url = OneClickUnsubscribe::urlForSendable($campaign, $contact);
        $campaign->delete();

        $this->get($url)->assertNotFound();
        $this->assertNull($contact->fresh()->unsubscribed_at);
    }

    public function test_campaign_send_includes_rfc8058_headers(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $contact = $this->makeContact($workspace, ['email' => 'headers@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'from_name' => 'Sender',
            'content_html' => '<p>Hello</p>',
            'status' => 'sending',
            'total_recipients' => 1,
            'sending_started_at' => now(),
        ]);

        $pacer = Mockery::mock(SesSendPacer::class);
        $pacer->shouldReceive('wait')->once();

        (new SendBlastChunk($campaign, contactIds: [$contact->id]))->handle($pacer);

        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);

        $headers = $messages->first()->getOriginalMessage()->getHeaders();
        $listUnsub = $headers->get('List-Unsubscribe')?->getBodyAsString();
        $expectedUrl = OneClickUnsubscribe::urlForSendable($campaign, $contact);

        $this->assertSame('<mailto:unsubscribe@example.com?subject=unsubscribe>, <'.$expectedUrl.'>', $listUnsub);
        $this->assertSame(
            OneClickUnsubscribe::POST_HEADER,
            $headers->get('List-Unsubscribe-Post')?->getBodyAsString(),
        );
        $this->assertSame('<campaigns.example.com>', $headers->get('List-Id')?->getBodyAsString());
        $this->assertSame('list', $headers->get('Precedence')?->getBodyAsString());
        $this->assertDoesNotMatchRegularExpression('/^List-Unsubscribe: .+\r?\n\s+/m', $messages->first()->toString());
    }
}
