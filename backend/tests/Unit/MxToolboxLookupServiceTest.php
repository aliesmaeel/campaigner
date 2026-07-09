<?php

namespace Tests\Unit;

use App\Services\MxToolboxLookupService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MxToolboxLookupServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        config([
            'services.mxtoolbox.api_key' => '00000000-0000-0000-0000-000000000001',
            'services.mxtoolbox.base_url' => 'https://api.mxtoolbox.com/api/v1',
            'services.mxtoolbox.cache_seconds' => 300,
        ]);
    }

    public function test_parse_issues_maps_passed_failed_and_warnings(): void
    {
        $service = new MxToolboxLookupService();

        $issues = $service->parseIssues([
            'Passed' => [
                ['Name' => 'DMARC Record Published', 'Info' => 'DMARC Record found', 'Url' => 'https://example.com/passed'],
            ],
            'Warnings' => [
                ['Name' => 'DMARC Policy Not Enabled', 'Info' => 'Policy not enabled', 'Url' => ''],
            ],
            'Failed' => [
                ['Name' => 'DMARC Multiple Records', 'Info' => 'More than one DMARC record', 'Url' => 'https://example.com/failed'],
            ],
        ]);

        $this->assertCount(3, $issues);
        $this->assertSame('ok', $issues[0]['level']);
        $this->assertSame('warning', $issues[1]['level']);
        $this->assertSame('problem', $issues[2]['level']);
        $this->assertSame('DMARC Multiple Records', $issues[2]['name']);
    }

    public function test_group_status_prefers_problem_over_warning(): void
    {
        $service = new MxToolboxLookupService();

        $status = $service->groupStatus([
            ['level' => 'ok', 'name' => 'DMARC Record Published', 'info' => '', 'url' => ''],
            ['level' => 'warning', 'name' => 'DMARC Policy Not Enabled', 'info' => '', 'url' => ''],
            ['level' => 'problem', 'name' => 'DMARC Multiple Records', 'info' => '', 'url' => ''],
        ]);

        $this->assertSame('problem', $status);
    }

    public function test_lookup_issues_fetches_and_caches_dmarc_response(): void
    {
        Http::fake([
            'api.mxtoolbox.com/api/v1/lookup/dmarc/*' => Http::response([
                'Passed' => [
                    ['Name' => 'DMARC Record Published', 'Info' => 'found', 'Url' => ''],
                ],
                'Failed' => [
                    ['Name' => 'DMARC Multiple Records', 'Info' => 'duplicate', 'Url' => ''],
                ],
                'Warnings' => [],
            ], 200),
        ]);

        $service = new MxToolboxLookupService();
        $issues = $service->lookupIssues('dmarc', 'example.com');

        $this->assertNotNull($issues);
        $this->assertTrue($service->hasFailedNamed($issues, 'Multiple Records'));

        Http::assertSentCount(1);

        $service->lookupIssues('dmarc', 'example.com');
        Http::assertSentCount(1);
    }

    public function test_lookup_returns_null_on_http_error(): void
    {
        Http::fake([
            'api.mxtoolbox.com/api/v1/lookup/spf/*' => Http::response('Unauthorized', 401),
        ]);

        $service = new MxToolboxLookupService();
        $issues = $service->lookupIssues('spf', 'example.com');

        $this->assertNull($issues);
    }

    public function test_is_enabled_false_without_api_key(): void
    {
        config(['services.mxtoolbox.api_key' => '']);

        $service = new MxToolboxLookupService();

        $this->assertFalse($service->isEnabled());
        $this->assertNull($service->lookupIssues('dmarc', 'example.com'));
    }
}
