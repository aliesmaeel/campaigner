<?php

namespace Tests\Feature;

use App\Models\EmailSuppression;
use App\Services\SesSuppressionSyncService;
use Aws\MockHandler;
use Aws\Result;
use Aws\SesV2\SesV2Client;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SesSuppressionSyncTest extends TestCase
{
    use RefreshDatabase;

    private function fakeSes(array ...$pages): void
    {
        $mock = new MockHandler(array_map(fn (array $page) => new Result($page), $pages));
        $client = new SesV2Client([
            'version' => 'latest',
            'region' => 'us-east-1',
            'credentials' => ['key' => 'test', 'secret' => 'test'],
            'handler' => $mock,
        ]);

        $this->app->instance(SesSuppressionSyncService::class, new SesSuppressionSyncService($client));
    }

    public function test_imports_missing_addresses_across_pages_and_deactivates_contacts(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $bounced = $this->makeContact($workspace, ['email' => 'Parvinder@Example.com', 'is_active' => true]);
        $complained = $this->makeContact($workspace, ['email' => 'angry@example.com', 'is_active' => true]);
        $untouched = $this->makeContact($workspace, ['email' => 'fine@example.com', 'is_active' => true]);

        $this->fakeSes(
            [
                'SuppressedDestinationSummaries' => [
                    ['EmailAddress' => 'Parvinder@Example.com', 'Reason' => 'BOUNCE', 'LastUpdateTime' => '2026-07-08T06:23:59Z'],
                ],
                'NextToken' => 'page-2',
            ],
            [
                'SuppressedDestinationSummaries' => [
                    ['EmailAddress' => 'angry@example.com', 'Reason' => 'COMPLAINT', 'LastUpdateTime' => '2026-07-09T10:00:00Z'],
                ],
            ],
        );

        $this->artisan('ses:sync-suppressions')->assertSuccessful();

        $row = EmailSuppression::where('email', 'parvinder@example.com')->first();
        $this->assertNotNull($row);
        $this->assertSame(EmailSuppression::REASON_HARD_BOUNCE, $row->reason);
        $this->assertSame(SesSuppressionSyncService::SUB_TYPE, $row->sub_type);
        $this->assertSame(
            EmailSuppression::REASON_COMPLAINT,
            EmailSuppression::where('email', 'angry@example.com')->value('reason'),
        );

        $this->assertFalse($bounced->fresh()->is_active);
        $this->assertFalse($complained->fresh()->is_active);
        $this->assertTrue($untouched->fresh()->is_active);
    }

    public function test_keeps_existing_suppression_details(): void
    {
        EmailSuppression::suppress('known@example.com', EmailSuppression::REASON_MANUAL, 'admin_bounce_suppress');

        $this->fakeSes([
            'SuppressedDestinationSummaries' => [
                ['EmailAddress' => 'known@example.com', 'Reason' => 'BOUNCE', 'LastUpdateTime' => '2026-07-08T06:23:59Z'],
            ],
        ]);

        $result = app(SesSuppressionSyncService::class)->sync();

        $this->assertSame(0, $result['imported']);
        $row = EmailSuppression::where('email', 'known@example.com')->first();
        $this->assertSame(EmailSuppression::REASON_MANUAL, $row->reason);
        $this->assertSame('admin_bounce_suppress', $row->sub_type);
    }

    public function test_upgrades_expired_soft_bounce_cooldown(): void
    {
        EmailSuppression::suppress(
            'cooled@example.com',
            EmailSuppression::REASON_SOFT_BOUNCE,
            'MailboxFull',
            null,
            null,
            now()->subDay(),
        );

        $this->fakeSes([
            'SuppressedDestinationSummaries' => [
                ['EmailAddress' => 'cooled@example.com', 'Reason' => 'BOUNCE', 'LastUpdateTime' => '2026-07-08T06:23:59Z'],
            ],
        ]);

        $this->assertSame(1, app(SesSuppressionSyncService::class)->sync()['imported']);

        $row = EmailSuppression::where('email', 'cooled@example.com')->first();
        $this->assertSame(EmailSuppression::REASON_HARD_BOUNCE, $row->reason);
        $this->assertNull($row->expires_at);
    }

    public function test_dry_run_changes_nothing(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'dry@example.com', 'is_active' => true]);

        $this->fakeSes([
            'SuppressedDestinationSummaries' => [
                ['EmailAddress' => 'dry@example.com', 'Reason' => 'BOUNCE', 'LastUpdateTime' => '2026-07-08T06:23:59Z'],
            ],
        ]);

        $result = app(SesSuppressionSyncService::class)->sync(dryRun: true);

        $this->assertSame(['ses_total' => 1, 'imported' => 1, 'contacts_deactivated' => 1], $result);
        $this->assertFalse(EmailSuppression::where('email', 'dry@example.com')->exists());
        $this->assertTrue($contact->fresh()->is_active);
    }
}
