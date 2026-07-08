<?php

namespace App\Console\Commands;

use App\Jobs\SendBlast;
use App\Models\Campaign;
use App\Support\CampaignSendGuard;
use App\Support\EmailHtml;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class DispatchScheduledCampaigns extends Command
{
    protected $signature = 'campaigns:dispatch-scheduled';

    protected $description = 'Send one-time scheduled campaigns whose scheduled_at has passed';

    public function handle(): int
    {
        $due = Campaign::query()
            ->regular()
            ->where('status', 'scheduled')
            ->whereNotNull('scheduled_at')
            ->where('scheduled_at', '<=', now())
            ->get();

        $dispatched = 0;

        foreach ($due as $campaign) {
            try {
                if ($this->process($campaign)) {
                    $dispatched++;
                }
            } catch (\Throwable $e) {
                Log::error('Scheduled campaign dispatch failed', [
                    'campaign' => $campaign->id,
                    'error'    => $e->getMessage(),
                ]);
            }
        }

        $this->info("Dispatched {$dispatched} scheduled campaign(s) of {$due->count()} due.");

        return self::SUCCESS;
    }

    private function process(Campaign $campaign): bool
    {
        $workspace = $campaign->workspace?->loadMissing('owner');

        if (! $workspace || empty($campaign->content_html)) {
            $campaign->update(['status' => 'draft', 'scheduled_at' => null]);
            Log::warning('Scheduled campaign reverted to draft: not sendable', [
                'campaign' => $campaign->id,
            ]);

            return false;
        }

        $reason = CampaignSendGuard::blockReason($workspace, $campaign);
        if ($reason !== null) {
            $campaign->update(['status' => 'draft', 'scheduled_at' => null]);
            Log::warning('Scheduled campaign reverted to draft', [
                'campaign' => $campaign->id,
                'reason'   => $reason,
            ]);

            return false;
        }

        $campaign->update([
            'content_html'       => EmailHtml::hostImagesInHtml($campaign->content_html, $workspace->id),
            'scheduled_at'       => null,
            'sending_started_at' => now(),
        ]);
        $campaign->refresh();

        SendBlast::dispatch($campaign);

        return true;
    }
}
