<?php

namespace App\Support;

use App\Models\Newsletter;
use App\Models\NewsletterRun;
use Illuminate\Support\Carbon;

class NewsletterScheduler
{
    /**
     * Compute the next run time (in UTC) strictly after $from for the given newsletter.
     *
     * Weekly: the next occurrence of $day_of_week at $send_time in the newsletter timezone.
     * Monthly: the next occurrence of $day_of_month (capped at 28) at $send_time.
     */
    public function nextRunAt(Newsletter $newsletter, Carbon $from): Carbon
    {
        $tz = $newsletter->timezone ?: 'UTC';
        $local = $from->copy()->setTimezone($tz);
        [$hour, $minute] = $this->parseTime($newsletter->send_time);

        if ($newsletter->frequency === 'monthly') {
            $day = $this->clampDayOfMonth((int) ($newsletter->day_of_month ?? 1));

            $candidate = $local->copy()->startOfMonth()->setTime($hour, $minute, 0)->day($day);
            if ($candidate->lessThanOrEqualTo($local)) {
                $candidate = $local->copy()->startOfMonth()->addMonthNoOverflow()
                    ->setTime($hour, $minute, 0)->day($day);
            }
        } else {
            $targetDow = (int) ($newsletter->day_of_week ?? $local->dayOfWeek);
            $targetDow = (($targetDow % 7) + 7) % 7;

            $candidate = $local->copy()->setTime($hour, $minute, 0);
            $daysAhead = ($targetDow - $candidate->dayOfWeek + 7) % 7;
            if ($daysAhead === 0 && $candidate->lessThanOrEqualTo($local)) {
                $daysAhead = 7;
            }
            $candidate = $candidate->addDays($daysAhead);
        }

        return $candidate->setTimezone('UTC');
    }

    /**
     * Create a one-off NewsletterRun snapshot from a newsletter, ready to be dispatched.
     */
    public function materializeRun(Newsletter $newsletter): NewsletterRun
    {
        $date = Carbon::now($newsletter->timezone ?: 'UTC')->format('Y-m-d');

        return NewsletterRun::create([
            'workspace_id'     => $newsletter->workspace_id,
            'user_id'          => $newsletter->user_id,
            'newsletter_id'    => $newsletter->id,
            'name'             => "{$newsletter->name} - {$date}",
            'subject'          => $newsletter->subject,
            'from_name'        => $newsletter->from_name,
            'from_email'       => $newsletter->from_email,
            'reply_to'         => $newsletter->reply_to,
            'content_html'     => $newsletter->content_html,
            'content_json'     => $newsletter->content_json,
            'status'           => 'draft',
            'audience_type'    => $newsletter->audience_type,
            'audience_tag_ids' => $newsletter->audience_tag_ids,
        ]);
    }

    private function parseTime(?string $time): array
    {
        $time = $time ?: '09:00';
        $parts = explode(':', $time);
        $hour = isset($parts[0]) ? (int) $parts[0] : 9;
        $minute = isset($parts[1]) ? (int) $parts[1] : 0;

        $hour = max(0, min(23, $hour));
        $minute = max(0, min(59, $minute));

        return [$hour, $minute];
    }

    private function clampDayOfMonth(int $day): int
    {
        return max(1, min(28, $day));
    }
}
