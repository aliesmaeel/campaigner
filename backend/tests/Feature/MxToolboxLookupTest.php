<?php

namespace Tests\Feature;

use App\Jobs\RefreshMxToolboxForDomain;
use App\Services\MxToolboxLookupService;
use App\Services\SendingDomainMxToolboxEnricher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MxToolboxLookupTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.mxtoolbox.api_key' => 'test-key',
            'services.mxtoolbox.base_url' => 'https://mxtoolbox.test/api/v1',
            'services.mxtoolbox.cache_seconds' => 3600,
            'services.mxtoolbox.timeout' => 3,
            'services.mxtoolbox.connect_timeout' => 2,
        ]);
    }

    public function test_cache_only_email_auth_checks_send_no_http_and_mark_pending(): void
    {
        Http::fake();
        Http::preventStrayRequests();

        $service = app(MxToolboxLookupService::class);
        $result = $service->emailAuthChecks('mail.example.com', ['tok1', 'tok2', 'tok3'], useCache: true);

        $this->assertTrue($result['enabled']);
        $this->assertTrue($result['pending']);
        $this->assertFalse($result['available']);
        Http::assertNothingSent();
    }

    public function test_refresh_populates_cache_and_subsequent_cache_only_is_available(): void
    {
        Http::fake([
            'https://mxtoolbox.test/api/v1/lookup/dmarc/*' => Http::response([
                'Passed' => [['Name' => 'DMARC Record Published', 'Info' => 'ok', 'Url' => '']],
            ], 200),
            'https://mxtoolbox.test/api/v1/lookup/spf/*' => Http::response([
                'Passed' => [['Name' => 'SPF Record Published', 'Info' => 'ok', 'Url' => '']],
            ], 200),
            'https://mxtoolbox.test/api/v1/lookup/dkim/*' => Http::response([
                'Passed' => [['Name' => 'DKIM Record Published', 'Info' => 'ok', 'Url' => '']],
            ], 200),
        ]);

        $service = app(MxToolboxLookupService::class);
        $refreshed = $service->refreshEmailAuthChecks('mail.example.com', ['tok1']);

        $this->assertTrue($refreshed['available']);
        $this->assertFalse($refreshed['pending']);
        Http::assertSentCount(3);

        Http::fake();
        Http::preventStrayRequests();

        $cached = $service->emailAuthChecks('mail.example.com', ['tok1'], useCache: true);
        $this->assertTrue($cached['available']);
        $this->assertFalse($cached['pending']);
        $this->assertSame('ok', $cached['spf']['status']);
        Http::assertNothingSent();
    }

    public function test_refresh_job_writes_cache(): void
    {
        Http::fake([
            'https://mxtoolbox.test/api/v1/lookup/*' => Http::response([
                'Passed' => [['Name' => 'Record Published', 'Info' => 'ok', 'Url' => '']],
            ], 200),
        ]);

        (new RefreshMxToolboxForDomain('mail.example.com', ['tok1']))->handle(app(MxToolboxLookupService::class));

        $this->assertIsArray(Cache::get('mxtoolbox:spf:mail.example.com'));
        $this->assertIsArray(Cache::get('mxtoolbox:dmarc:mail.example.com'));
        $this->assertIsArray(Cache::get('mxtoolbox:dkim:mail.example.com:tok1'));
    }

    public function test_enricher_dispatches_job_when_cache_missing(): void
    {
        Bus::fake([RefreshMxToolboxForDomain::class]);
        Http::fake();
        Http::preventStrayRequests();

        $enricher = app(SendingDomainMxToolboxEnricher::class);
        $result = $enricher->enrich('mail.example.com', ['tok1'], [
            'dns_records' => [],
            'dns_checks' => [],
        ]);

        $this->assertTrue($result['mxtoolbox']['pending']);
        $this->assertFalse($result['mxtoolbox']['available']);
        Bus::assertDispatched(RefreshMxToolboxForDomain::class, function (RefreshMxToolboxForDomain $job) {
            return $job->domain === 'mail.example.com' && $job->dkimTokens === ['tok1'];
        });
        Http::assertNothingSent();
    }
}
