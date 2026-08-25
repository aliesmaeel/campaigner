<?php

namespace App\Services;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Support\ReportPeriod;

class NewsletterEngagementService
{
    public function engagement(Newsletter $newsletter, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $runs = $this->sentRuns($newsletter, $period);

        return [
            'summary' => $this->summary($newsletter, $runs, $period),
            'runs'    => $this->runs($runs, $period),
            'period'  => $period->toArray(),
        ];
    }

    /**
     * Runs of this newsletter that have actually been sent, newest first.
     *
     * @return \Illuminate\Support\Collection<int, NewsletterRun>
     */
    private function sentRuns(Newsletter $newsletter, ?ReportPeriod $period = null): \Illuminate\Support\Collection
    {
        $query = NewsletterRun::query()
            ->where('newsletter_id', $newsletter->id)
            ->whereNotNull('sent_at');
        $period?->constrainColumn($query, 'sent_at');

        return $query
            ->orderByDesc('sent_at')
            ->get();
    }

    /**
     * Totals for the selected runs (lifetime, or a date window when a period is set).
     *
     * @param \Illuminate\Support\Collection<int, NewsletterRun> $runs
     */
    private function summary(Newsletter $newsletter, \Illuminate\Support\Collection $runs, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $ids = $runs->pluck('id')->all();

        $rate = static fn (int|float $num, int|float $den): float => $den > 0
            ? round(100 * $num / $den, 2)
            : 0.0;

        if (empty($ids)) {
            return [
                'recipients'         => 0,
                'sent'               => 0,
                'delivered'          => 0,
                'failed'             => 0,
                'bounced'            => 0,
                'complained'         => 0,
                'opens'              => 0,
                'unique_opens'       => 0,
                'clicks'             => 0,
                'unique_clicks'      => 0,
                'unsubscribes'       => 0,
                'spam_reports'       => 0,
                'delivery_rate'      => 0.0,
                'open_rate'          => 0.0,
                'click_rate'         => 0.0,
                'click_to_open_rate' => 0.0,
                'bounce_rate'        => 0.0,
                'complaint_rate'     => 0.0,
                'unsubscribe_rate'   => 0.0,
                'runs'               => 0,
                'sent_at'            => null,
            ];
        }

        $sends = EmailSend::where('sendable_type', 'newsletter_run')->whereIn('sendable_id', $ids);
        $base  = EmailEngagementEvent::where('sendable_type', 'newsletter_run')->whereIn('sendable_id', $ids);
        $period->constrainSends($sends);
        $period->constrainOccurredAt($base);

        $bounced    = (clone $sends)->where('status', 'bounced')->count();
        $complained = (clone $sends)->where('status', 'complained')->count();
        $failed     = (clone $sends)->where('status', 'failed')->count();
        $delivered  = (clone $sends)->where('status', 'sent')->count();
        $attempted  = $bounced + $complained + $failed + $delivered;

        $opens        = (clone $base)->where('event_type', 'open')->count();
        $uniqueOpens  = (clone $base)->where('event_type', 'open')->distinct('email')->count('email');
        $clicks       = (clone $base)->where('event_type', 'click')->count();
        $uniqueClicks = (clone $base)->where('event_type', 'click')->distinct('email')->count('email');
        $unsubscribes = (clone $base)->where('event_type', 'unsubscribe')->count();
        $spamReports  = (clone $base)->where('event_type', 'spam_report')->count();

        $recipients = (int) $runs->sum('total_recipients');
        $sent = (int) $runs->sum('sent_count');
        if ($period->isBounded()) {
            $recipients = (clone $sends)->count();
            $sent = (clone $sends)->whereNotNull('sent_at')->count();
        }

        return [
            'recipients'         => $recipients,
            'sent'               => $sent,
            'delivered'          => $delivered,
            'failed'             => $failed,
            'bounced'            => $bounced,
            'complained'         => $complained,
            'opens'              => $opens,
            'unique_opens'       => $uniqueOpens,
            'clicks'             => $clicks,
            'unique_clicks'      => $uniqueClicks,
            'unsubscribes'       => $unsubscribes,
            'spam_reports'       => $spamReports,
            'delivery_rate'      => $rate($delivered, $attempted),
            'open_rate'          => $rate($uniqueOpens, $delivered),
            'click_rate'         => $rate($uniqueClicks, $delivered),
            'click_to_open_rate' => $rate($uniqueClicks, $uniqueOpens),
            'bounce_rate'        => $rate($bounced, $attempted),
            'complaint_rate'     => $attempted > 0 ? round(100 * $complained / $attempted, 3) : 0.0,
            'unsubscribe_rate'   => $rate($unsubscribes, $delivered),
            'runs'               => $runs->count(),
            'sent_at'            => $runs->first()?->sent_at?->toIso8601String(),
        ];
    }

    /**
     * Lightweight per-run metrics for the runs table.
     *
     * @param \Illuminate\Support\Collection<int, NewsletterRun> $runs
     * @return list<array<string, mixed>>
     */
    private function runs(\Illuminate\Support\Collection $runs, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $ids = $runs->pluck('id')->all();
        if (empty($ids)) {
            return [];
        }

        $rate = static fn (int|float $num, int|float $den): float => $den > 0
            ? round(100 * $num / $den, 2)
            : 0.0;

        $deliveredQuery = EmailSend::where('sendable_type', 'newsletter_run')
            ->whereIn('sendable_id', $ids)
            ->where('status', 'sent');
        $period->constrainSends($deliveredQuery);
        $delivered = $deliveredQuery
            ->selectRaw('sendable_id, COUNT(*) as c')
            ->groupBy('sendable_id')
            ->pluck('c', 'sendable_id');

        $uniqueOpensQuery = EmailEngagementEvent::where('sendable_type', 'newsletter_run')
            ->whereIn('sendable_id', $ids)
            ->where('event_type', 'open');
        $period->constrainOccurredAt($uniqueOpensQuery);
        $uniqueOpens = $uniqueOpensQuery
            ->selectRaw('sendable_id, COUNT(DISTINCT email) as c')
            ->groupBy('sendable_id')
            ->pluck('c', 'sendable_id');

        $uniqueClicksQuery = EmailEngagementEvent::where('sendable_type', 'newsletter_run')
            ->whereIn('sendable_id', $ids)
            ->where('event_type', 'click');
        $period->constrainOccurredAt($uniqueClicksQuery);
        $uniqueClicks = $uniqueClicksQuery
            ->selectRaw('sendable_id, COUNT(DISTINCT email) as c')
            ->groupBy('sendable_id')
            ->pluck('c', 'sendable_id');

        $unsubscribesQuery = EmailEngagementEvent::where('sendable_type', 'newsletter_run')
            ->whereIn('sendable_id', $ids)
            ->where('event_type', 'unsubscribe');
        $period->constrainOccurredAt($unsubscribesQuery);
        $unsubscribes = $unsubscribesQuery
            ->selectRaw('sendable_id, COUNT(*) as c')
            ->groupBy('sendable_id')
            ->pluck('c', 'sendable_id');

        return $runs->map(function (NewsletterRun $run) use ($delivered, $uniqueOpens, $uniqueClicks, $unsubscribes, $rate) {
            $d  = (int) ($delivered[$run->id] ?? 0);
            $uo = (int) ($uniqueOpens[$run->id] ?? 0);
            $uc = (int) ($uniqueClicks[$run->id] ?? 0);

            return [
                'run_id'        => $run->id,
                'name'          => $run->name,
                'sent_at'       => $run->sent_at?->toIso8601String(),
                'recipients'    => (int) $run->total_recipients,
                'delivered'     => $d,
                'unique_opens'  => $uo,
                'unique_clicks' => $uc,
                'open_rate'     => $rate($uo, $d),
                'click_rate'    => $rate($uc, $d),
                'unsubscribes'  => (int) ($unsubscribes[$run->id] ?? 0),
            ];
        })->all();
    }
}
