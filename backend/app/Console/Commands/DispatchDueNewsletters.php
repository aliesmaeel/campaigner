<?php

namespace App\Console\Commands;

use App\Jobs\SendBlast;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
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

    public function handle(NewsletterScheduler $scheduler): int
    {
        $due = Newsletter::query()
            ->where('status', 'active')
            ->whereNotNull('next_run_at')
            ->where('next_run_at', '<=', now())
            ->get();

        $dispatched = 0;

        foreach ($due as $newsletter) {
            try {
                if ($this->process($newsletter, $scheduler)) {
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

    private function process(Newsletter $newsletter, NewsletterScheduler $scheduler): bool
    {
        $now = Carbon::now();
        $workspace = $newsletter->workspace?->loadMissing('owner');

        if (! $workspace) {
            Log::warning('Newsletter skipped: workspace missing', ['newsletter' => $newsletter->id]);
            $this->advance($newsletter, $scheduler, $now);

            return false;
        }

        if (empty($newsletter->content_html)) {
            Log::warning('Newsletter skipped: no content', ['newsletter' => $newsletter->id]);
            $this->advance($newsletter, $scheduler, $now);

            return false;
        }

        $probe = new NewsletterRun([
            'workspace_id'     => $newsletter->workspace_id,
            'from_email'       => $newsletter->from_email,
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
        $run->update([
            'content_html' => EmailHtml::hostImagesInHtml($run->content_html, $workspace->id),
        ]);
        $run->refresh();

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
