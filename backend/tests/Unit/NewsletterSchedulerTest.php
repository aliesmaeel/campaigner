<?php

namespace Tests\Unit;

use App\Models\Newsletter;
use App\Support\NewsletterScheduler;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class NewsletterSchedulerTest extends TestCase
{
    private function newsletter(array $attrs): Newsletter
    {
        $n = new Newsletter();
        foreach ($attrs as $key => $value) {
            $n->{$key} = $value;
        }

        return $n;
    }

    public function test_weekly_picks_next_matching_day_at_send_time(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'weekly',
            'day_of_week' => 1, // Monday
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        // 2026-07-01 is a Wednesday.
        $from = Carbon::parse('2026-07-01 12:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame(1, $next->dayOfWeek);
        $this->assertSame('09:00', $next->format('H:i'));
        $this->assertTrue($next->greaterThan($from));
        $this->assertSame('2026-07-06', $next->toDateString());
    }

    public function test_weekly_same_day_after_send_time_rolls_to_next_week(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'weekly',
            'day_of_week' => 1,
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        // 2026-06-29 is a Monday; 10:00 is past the 09:00 send time.
        $from = Carbon::parse('2026-06-29 10:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame('2026-07-06', $next->toDateString());
    }

    public function test_weekly_same_day_before_send_time_stays_today(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'weekly',
            'day_of_week' => 1,
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        $from = Carbon::parse('2026-06-29 08:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame('2026-06-29', $next->toDateString());
        $this->assertSame('09:00', $next->format('H:i'));
    }

    public function test_monthly_picks_day_this_month_when_in_future(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'monthly',
            'day_of_month' => 15,
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        $from = Carbon::parse('2026-06-10 12:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame('2026-06-15', $next->toDateString());
    }

    public function test_monthly_rolls_to_next_month_when_day_passed(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'monthly',
            'day_of_month' => 15,
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        $from = Carbon::parse('2026-06-20 12:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame('2026-07-15', $next->toDateString());
    }

    public function test_monthly_day_is_capped_at_28(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'monthly',
            'day_of_month' => 31,
            'send_time' => '09:00',
            'timezone' => 'UTC',
        ]);

        $from = Carbon::parse('2026-02-01 00:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        $this->assertSame(28, $next->day);
        $this->assertSame('2026-02-28', $next->toDateString());
    }

    public function test_send_time_is_interpreted_in_newsletter_timezone(): void
    {
        $scheduler = new NewsletterScheduler();
        $n = $this->newsletter([
            'frequency' => 'monthly',
            'day_of_month' => 15,
            'send_time' => '09:00',
            'timezone' => 'America/New_York',
        ]);

        $from = Carbon::parse('2026-07-01 12:00:00', 'UTC');
        $next = $scheduler->nextRunAt($n, $from);

        // 09:00 EDT (UTC-4 in July) == 13:00 UTC.
        $this->assertTrue($next->equalTo(Carbon::parse('2026-07-15 13:00:00', 'UTC')));
    }
}
