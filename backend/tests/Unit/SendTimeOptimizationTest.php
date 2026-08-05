<?php

namespace Tests\Unit;

use App\Services\SendTimeOptimizationService;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\TestCase;

class SendTimeOptimizationTest extends TestCase
{
    public function test_fallback_uses_window_start_when_no_best_hour(): void
    {
        $window = Carbon::parse('2026-08-10 15:30:00', 'UTC');
        $now = Carbon::parse('2026-08-10 14:00:00', 'UTC');

        $sendAt = SendTimeOptimizationService::resolveSendAt($window, null, $now);

        $this->assertTrue($sendAt->equalTo($window));
    }

    public function test_best_hour_later_same_day(): void
    {
        $window = Carbon::parse('2026-08-10 09:00:00', 'UTC');
        $now = Carbon::parse('2026-08-10 08:00:00', 'UTC');

        $sendAt = SendTimeOptimizationService::resolveSendAt($window, 14, $now);

        $this->assertSame('2026-08-10 14:00:00', $sendAt->format('Y-m-d H:i:s'));
    }

    public function test_best_hour_already_passed_rolls_to_next_day(): void
    {
        $window = Carbon::parse('2026-08-10 15:00:00', 'UTC');
        $now = Carbon::parse('2026-08-10 15:00:00', 'UTC');

        $sendAt = SendTimeOptimizationService::resolveSendAt($window, 7, $now);

        $this->assertSame('2026-08-11 07:00:00', $sendAt->format('Y-m-d H:i:s'));
    }

    public function test_past_candidate_clamps_to_now(): void
    {
        $window = Carbon::parse('2026-08-10 09:00:00', 'UTC');
        $now = Carbon::parse('2026-08-10 16:00:00', 'UTC');

        $sendAt = SendTimeOptimizationService::resolveSendAt($window, 14, $now);

        $this->assertTrue($sendAt->equalTo($now));
    }
}
