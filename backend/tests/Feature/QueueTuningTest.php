<?php

namespace Tests\Feature;

use App\Models\PlatformSetting;
use App\Services\QueueCapacityPlanner;
use App\Services\SesQuotaService;
use App\Support\HorizonTuning;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class QueueTuningTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();

        // Pin SES to a known ceiling so the maths is deterministic.
        $this->mock(SesQuotaService::class, function ($mock) {
            $mock->shouldReceive('quota')->andReturn([
                'daily_limit' => 50000.0,
                'sent' => 0.0,
                'remaining' => 50000.0,
                'max_send_rate' => 14.0,
                'region' => 'us-east-1',
                'unlimited' => false,
            ]);
        });
    }

    private function plan(array $overrides = []): array
    {
        return array_merge([
            'mail_workers' => 3,
            'default_workers' => 4,
            'mail_memory_mb' => 256,
            'default_memory_mb' => 256,
            'campaign_size' => 50000,
            'seconds_per_email' => 0.2,
        ], $overrides);
    }

    public function test_throughput_is_capped_by_ses_not_worker_count(): void
    {
        $planner = app(QueueCapacityPlanner::class);

        $three = $planner->project($this->plan(['mail_workers' => 3]));
        $twenty = $planner->project($this->plan(['mail_workers' => 20]));

        // 14 * 0.95 = 13.3/s ceiling. Both plans sit on it.
        $this->assertSame(13.3, $three['throughput']['emails_per_second']);
        $this->assertSame(13.3, $twenty['throughput']['emails_per_second']);
        $this->assertSame('ses', $twenty['throughput']['bound_by']);

        // The whole point of the screen: 17 extra workers buy zero speed.
        $this->assertSame(
            $three['campaign']['send_seconds'],
            $twenty['campaign']['send_seconds'],
        );
        $this->assertSame(17, $twenty['throughput']['wasted_mail_workers']);
    }

    public function test_too_few_workers_are_worker_bound(): void
    {
        $result = app(QueueCapacityPlanner::class)->project($this->plan(['mail_workers' => 1]));

        // One worker at 0.2s/email tops out at 5/s, well under the SES cap.
        $this->assertSame(5.0, $result['throughput']['emails_per_second']);
        $this->assertSame('workers', $result['throughput']['bound_by']);
        $this->assertSame(0, $result['throughput']['wasted_mail_workers']);
    }

    public function test_optimal_worker_count_tracks_per_email_cost(): void
    {
        $planner = app(QueueCapacityPlanner::class);

        // ceil(13.3 * 0.2) = 3
        $fast = $planner->project($this->plan(['seconds_per_email' => 0.2]));
        $this->assertSame(3, $fast['throughput']['optimal_mail_workers']);

        // Slower per-email work needs more workers to reach the same ceiling:
        // ceil(13.3 * 0.6) = 8
        $slow = $planner->project($this->plan(['seconds_per_email' => 0.6]));
        $this->assertSame(8, $slow['throughput']['optimal_mail_workers']);
    }

    public function test_worst_case_memory_uses_the_configured_limit(): void
    {
        $result = app(QueueCapacityPlanner::class)->project($this->plan([
            'mail_workers' => 20,
            'default_workers' => 4,
            'mail_memory_mb' => 256,
            'default_memory_mb' => 256,
        ]));

        $overhead = $result['memory']['overhead_mb'];

        // Horizon only recycles a worker once it crosses `memory`, so that is
        // the real ceiling: 24 workers * 256 MB.
        $this->assertSame(24 * 256 + $overhead, $result['memory']['worst_queue_mb']);

        // Typical usage is measured RSS, which is far lower than the limit.
        $this->assertLessThan(
            $result['memory']['worst_queue_mb'],
            $result['memory']['typical_queue_mb'],
        );
    }

    public function test_campaign_floor_time_is_independent_of_workers(): void
    {
        $planner = app(QueueCapacityPlanner::class);

        $result = $planner->project($this->plan(['mail_workers' => 32, 'campaign_size' => 50000]));

        // 50000 / 13.3 = 3760s, whatever the worker count.
        $this->assertSame(3760, $result['campaign']['floor_seconds']);
        $this->assertSame(3760, $result['campaign']['send_seconds']);
    }

    public function test_daily_quota_overrun_is_flagged(): void
    {
        $result = app(QueueCapacityPlanner::class)->project($this->plan(['campaign_size' => 80000]));

        $this->assertTrue($result['campaign']['exceeds_daily_quota']);
    }

    public function test_settings_round_trip_and_clamp(): void
    {
        $saved = HorizonTuning::update([
            'supervisor-mail' => ['maxProcesses' => 999, 'memory' => 4096, 'nice' => 50],
        ]);

        // Guard rails hold: an admin typo cannot request 999 workers.
        $this->assertSame(HorizonTuning::MAX_PROCESSES_CEILING, $saved['supervisor-mail']['maxProcesses']);
        $this->assertSame(HorizonTuning::MEMORY_CEILING_MB, $saved['supervisor-mail']['memory']);
        $this->assertSame(19, $saved['supervisor-mail']['nice']);

        $this->assertDatabaseHas('platform_settings', ['key' => HorizonTuning::KEY]);

        HorizonTuning::forget();
        $this->assertDatabaseMissing('platform_settings', ['key' => HorizonTuning::KEY]);
    }

    public function test_saved_overrides_reach_horizon_config(): void
    {
        PlatformSetting::query()->updateOrCreate(
            ['key' => HorizonTuning::KEY],
            ['value' => ['supervisor-mail' => ['maxProcesses' => 6, 'memory' => 192, 'nice' => 5]]],
        );
        Cache::forget(HorizonTuning::CACHE_KEY);

        HorizonTuning::applyToConfig();

        $env = config('app.env');
        $this->assertSame(6, config("horizon.environments.{$env}.supervisor-mail.maxProcesses"));
        $this->assertSame(192, config("horizon.environments.{$env}.supervisor-mail.memory"));
        $this->assertSame(5, config("horizon.environments.{$env}.supervisor-mail.nice"));
    }

    public function test_endpoint_requires_super_admin(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson('/api/admin/queue/tuning')
            ->assertForbidden();
    }

    public function test_super_admin_can_read_and_save(): void
    {
        ['user' => $admin] = $this->createUserWithWorkspace();
        $admin->update(['is_super_admin' => true]);

        $this->actingAsUser($admin)
            ->getJson('/api/admin/queue/tuning')
            ->assertOk()
            ->assertJsonStructure([
                'server' => ['memory', 'cpu', 'workers'],
                'ses' => ['max_send_rate', 'pacer_rate'],
                'settings',
                'measured',
            ]);

        $this->actingAsUser($admin)
            ->putJson('/api/admin/queue/tuning', [
                'supervisor-mail' => ['maxProcesses' => 3, 'memory' => 256, 'nice' => 5],
                'supervisor-default' => ['maxProcesses' => 4, 'memory' => 256, 'nice' => 0],
            ])
            ->assertOk()
            ->assertJsonPath('settings.supervisor-mail.maxProcesses', 3)
            ->assertJsonPath('settings.supervisor-mail.nice', 5);
    }

    public function test_project_endpoint_rejects_out_of_range_workers(): void
    {
        ['user' => $admin] = $this->createUserWithWorkspace();
        $admin->update(['is_super_admin' => true]);

        $this->actingAsUser($admin)
            ->postJson('/api/admin/queue/tuning/project', $this->plan(['mail_workers' => 500]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('mail_workers');
    }
}
