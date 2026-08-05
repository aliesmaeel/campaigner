<?php

namespace App\Console\Commands;

use App\Jobs\SendBlast;
use App\Models\Campaign;
use App\Models\EmailSend;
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
            $campaign->update(['status' => 'draft', 'scheduled_at' => null, 'scheduled_at_b' => null]);
            Log::warning('Scheduled campaign reverted to draft: not sendable', [
                'campaign' => $campaign->id,
            ]);

            return false;
        }

        $onlyVariant = $this->sendTimeWave($campaign);

        $reason = CampaignSendGuard::blockReason($workspace, $campaign);
        // Wave A already reserved the full audience against the monthly cap.
        if (in_array($reason, ['monthly_limit', 'payg_spend_cap', 'payg_billing_hold'], true) && $onlyVariant === 'b') {
            $reason = null;
        }
        if ($reason !== null) {
            $campaign->update(['status' => 'draft', 'scheduled_at' => null, 'scheduled_at_b' => null]);
            Log::warning('Scheduled campaign reverted to draft', [
                'campaign' => $campaign->id,
                'reason'   => $reason,
            ]);

            return false;
        }

        // Keep the planned instant as the send-time optimization window start
        // (and fallback time) before clearing scheduled_at.
        $windowStart = $campaign->sending_started_at ?? $campaign->scheduled_at ?? now();

        $campaign->update([
            'content_html'       => EmailHtml::hostImagesInHtml($campaign->content_html, $workspace->id),
            'scheduled_at'       => null,
            'sending_started_at' => $windowStart,
        ]);
        $campaign->refresh();

        SendBlast::dispatch($campaign, $onlyVariant);

        return true;
    }

    /** @return 'a'|'b'|null */
    private function sendTimeWave(Campaign $campaign): ?string
    {
        if (!$campaign->isSendTimeAb()) {
            return null;
        }

        $hasVariantA = EmailSend::query()
            ->where('sendable_type', $campaign->getMorphClass())
            ->where('sendable_id', $campaign->getKey())
            ->where('ab_variant', 'a')
            ->exists();

        return $hasVariantA ? 'b' : 'a';
    }
}
