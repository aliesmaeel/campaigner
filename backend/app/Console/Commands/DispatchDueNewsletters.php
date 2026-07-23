<?php

namespace App\Console\Commands;

use App\Jobs\SendBlast;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Services\Rss\NewsletterRssService;
use App\Services\Rss\RssFeedException;
use App\Support\CampaignSendGuard;
use App\Support\EmailHtml;
use App\Support\NewsletterScheduler;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

class DispatchDueNewsletters extends Command
{
    protected $signature = 'newsletters:dispatch-due';

    protected $description = 'Send recurring newsletters whose next run time has arrived';

    public function handle(NewsletterScheduler $scheduler, NewsletterRssService $rss): int
    {
        $due = Newsletter::query()
            ->where('status', 'active')
            ->whereNotNull('next_run_at')
            ->where('next_run_at', '<=', now())
            ->get();

        $dispatched = 0;

        foreach ($due as $newsletter) {
            try {
                if ($this->process($newsletter, $scheduler, $rss)) {
                    $dispatched++;
                }
            } catch (\Throwable $e) {
                Log::error('Newsletter dispatch failed', [
                    'newsletter' => $newsletter->id,
                    'error'      => $e->getMessage(),
                ]);
            }
        }

        $this->info("Dispatched {$dispatched} newsletter(s) of {$due->count()} due.");

        return self::SUCCESS;
    }

    private function process(Newsletter $newsletter, NewsletterScheduler $scheduler, NewsletterRssService $rss): bool
    {
        $now = Carbon::now();
        $workspace = $newsletter->workspace?->loadMissing('owner');

        if (! $workspace) {
            Log::warning('Newsletter skipped: workspace missing', ['newsletter' => $newsletter->id]);
            $this->advance($newsletter, $scheduler, $now);

            return false;
        }

        $digest = null;
        if ($rss->isRss($newsletter)) {
            if (! $rss->hasFeedConfigured($newsletter)) {
                Log::warning('Newsletter skipped: RSS feed URL missing', ['newsletter' => $newsletter->id]);
                $this->advance($newsletter, $scheduler, $now);

                return false;
            }

            try {
                $digest = $rss->prepareDigest($newsletter);
            } catch (RssFeedException $e) {
                Log::warning('Newsletter skipped: RSS fetch failed', [
                    'newsletter' => $newsletter->id,
                    'error'      => $e->getMessage(),
                ]);
                $this->advance($newsletter, $scheduler, $now);

                return false;
            }

            if ($digest === null) {
                Log::info('Newsletter skipped: no new RSS items', ['newsletter' => $newsletter->id]);
                $this->advance($newsletter, $scheduler, $now);

                return false;
            }
        } elseif (empty($newsletter->content_html)) {
            Log::warning('Newsletter skipped: no content', ['newsletter' => $newsletter->id]);
            $this->advance($newsletter, $scheduler, $now);

            return false;
        }

        $probe = new NewsletterRun([
            'workspace_id'        => $newsletter->workspace_id,
            'from_email'          => $newsletter->from_email,
            'audience_type'       => $newsletter->audience_type,
            'audience_tag_ids'    => $newsletter->audience_tag_ids,
            'audience_segment_id' => $newsletter->audience_segment_id,
        ]);
        $probe->setRelation('workspace', $workspace);

        $reason = CampaignSendGuard::blockReason($workspace, $probe);
        if ($reason !== null) {
            Log::warning('Newsletter occurrence skipped', [
                'newsletter' => $newsletter->id,
                'reason'     => $reason,
            ]);
            $this->advance($newsletter, $scheduler, $now);

            return false;
        }

        $run = $scheduler->materializeRun($newsletter);
        $html = $digest['html'] ?? $run->content_html;
        $run->update([
            'content_html' => EmailHtml::hostImagesInHtml($html, $workspace->id),
            'content_json' => $digest !== null ? null : $run->content_json,
        ]);
        $run->refresh();

        if ($digest !== null) {
            $rss->markSeen($newsletter, $digest['guids']);
        }

        SendBlast::dispatch($run);

        $newsletter->update([
            'last_run_at' => $now,
            'next_run_at' => $scheduler->nextRunAt($newsletter, $now),
            'runs_count'  => $newsletter->runs_count + 1,
        ]);

        return true;
    }

    private function advance(Newsletter $newsletter, NewsletterScheduler $scheduler, Carbon $now): void
    {
        $newsletter->update([
            'last_run_at' => $now,
            'next_run_at' => $scheduler->nextRunAt($newsletter, $now),
        ]);
    }
}
