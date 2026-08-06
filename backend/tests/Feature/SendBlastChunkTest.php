<?php

namespace Tests\Feature;

use App\Jobs\SendBlastChunk;
use App\Models\EmailSend;
use App\Support\SesSendPacer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Mockery;
use Tests\TestCase;

class SendBlastChunkTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

    public function test_delivers_contact_and_records_sent(): void
    {
        Mail::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $contact = $this->makeContact($workspace, ['email' => 'recipient@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'from_name' => 'Sender',
            'content_html' => '<p>Hello {{name}}</p>',
            'status' => 'sending',
            'total_recipients' => 1,
            'sending_started_at' => now(),
        ]);

        $pacer = Mockery::mock(SesSendPacer::class);
        $pacer->shouldReceive('wait')->once();

        $job = new SendBlastChunk($campaign, contactIds: [$contact->id]);
        $job->handle($pacer);

        $send = EmailSend::where('sendable_id', $campaign->id)
            ->where('contact_id', $contact->id)
            ->first();

        $this->assertNotNull($send);
        $this->assertSame('sent', $send->status);
        $this->assertSame('recipient@example.com', $send->email);
        $this->assertNotNull($send->sent_at);
        $this->assertSame(1, $campaign->fresh()->sent_count);
    }

    public function test_records_failed_when_mail_throws(): void
    {
        Mail::fake();
        Mail::shouldReceive('html')->once()->andThrow(new \RuntimeException('SES down'));

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $contact = $this->makeContact($workspace, ['email' => 'fail@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sending',
            'total_recipients' => 1,
        ]);

        $pacer = Mockery::mock(SesSendPacer::class);
        $pacer->shouldReceive('wait')->once();

        (new SendBlastChunk($campaign, contactIds: [$contact->id]))->handle($pacer);

        $send = EmailSend::where('contact_id', $contact->id)->first();
        $this->assertSame('failed', $send->status);
        $this->assertStringContainsString('SES down', (string) $send->error);
    }

    public function test_skips_already_sent_contact(): void
    {
        Mail::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $contact = $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sending',
            'total_recipients' => 1,
        ]);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        $pacer = Mockery::mock(SesSendPacer::class);
        $pacer->shouldReceive('wait')->never();

        (new SendBlastChunk($campaign, contactIds: [$contact->id]))->handle($pacer);

        Mail::assertNothingSent();
        $this->assertSame(1, EmailSend::where('contact_id', $contact->id)->count());
    }
}
