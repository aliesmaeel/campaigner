<?php

namespace App\Jobs;

use App\Models\AssistantExport;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\Segment;
use App\Support\SegmentRuleEvaluator;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class ProcessAssistantExport implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;

    public int $tries = 1;

    public function __construct(public AssistantExport $export) {}

    public function handle(): void
    {
        $export = $this->export->fresh();
        if (! $export) {
            return;
        }

        try {
            $export->update([
                'status' => 'processing',
                'started_at' => now(),
                'error_message' => null,
            ]);

            $type = (string) data_get($export->params, 'type', $export->segment_id ? 'segment' : 'campaign_recipients');

            if ($type === 'campaign_recipients') {
                $this->exportCampaignRecipients($export);
            } else {
                $this->exportSegment($export);
            }
        } catch (\Throwable $e) {
            Log::error('assistant.export.failed', [
                'export_id' => $export->id,
                'message' => $e->getMessage(),
            ]);
            $export->update([
                'status' => 'failed',
                'error_message' => mb_substr($e->getMessage(), 0, 1000),
                'completed_at' => now(),
            ]);
        }
    }

    private function exportSegment(AssistantExport $export): void
    {
        $segment = Segment::query()
            ->where('workspace_id', $export->workspace_id)
            ->where('id', $export->segment_id)
            ->first();

        if (! $segment) {
            throw new \RuntimeException('Segment not found.');
        }

        $rules = is_array($segment->rules) ? $segment->rules : ['match' => 'all', 'conditions' => []];

        $query = Contact::query()
            ->where('workspace_id', $export->workspace_id)
            ->active()
            ->subscribed()
            ->whereNotExists(function ($sub) {
                $sub->selectRaw('1')
                    ->from('email_suppressions')
                    ->whereColumn('email_suppressions.email', 'contacts.email');
                \App\Models\EmailSuppression::constrainActive($sub);
            })
            ->orderBy('id');

        SegmentRuleEvaluator::apply($query, $rules, (int) $export->workspace_id);

        $total = (clone $query)->count();
        $export->update(['total_rows' => $total]);

        $campaignId = $export->campaign_id ? (int) $export->campaign_id : null;
        [$opened, $clicked] = $this->engagementMaps($campaignId);

        $handle = $this->openCsv($export);
        $headers = ['email', 'first_name', 'last_name', 'subscribed_at'];
        if ($campaignId) {
            $headers[] = 'opened';
            $headers[] = 'clicked';
        }
        fputcsv($handle, $headers);

        $processed = 0;
        $query->chunkById(200, function ($contacts) use ($handle, $campaignId, $opened, $clicked, $export, &$processed) {
            foreach ($contacts as $contact) {
                $row = [
                    $contact->email,
                    $contact->first_name,
                    $contact->last_name,
                    optional($contact->subscribed_at)?->toIso8601String(),
                ];
                if ($campaignId) {
                    $email = strtolower((string) $contact->email);
                    $row[] = isset($opened[$email]) ? '1' : '0';
                    $row[] = isset($clicked[$email]) ? '1' : '0';
                }
                fputcsv($handle, $row);
                $processed++;
            }
            $export->update(['processed_rows' => $processed]);
        });

        fclose($handle);
        $this->markCompleted($export, $processed);
    }

    private function exportCampaignRecipients(AssistantExport $export): void
    {
        $campaignId = (int) ($export->campaign_id ?: data_get($export->params, 'campaign_id'));
        $campaign = Campaign::query()
            ->where('workspace_id', $export->workspace_id)
            ->where('id', $campaignId)
            ->first();

        if (! $campaign) {
            throw new \RuntimeException('Campaign not found.');
        }

        $audience = strtolower((string) data_get($export->params, 'audience', 'all'));
        if (! in_array($audience, ['all', 'openers', 'non_openers', 'clickers'], true)) {
            $audience = 'all';
        }

        [$opened, $clicked] = $this->engagementMaps($campaign->id);

        $baseQuery = EmailSend::query()
            ->where('sendable_type', 'campaign')
            ->where('sendable_id', $campaign->id)
            ->orderBy('id');

        $totalEstimate = (clone $baseQuery)->count();
        $export->update(['total_rows' => $totalEstimate]);

        $handle = $this->openCsv($export);
        fputcsv($handle, ['email', 'first_name', 'last_name', 'status', 'sent_at', 'opened', 'clicked']);

        $processed = 0;
        $written = 0;
        $baseQuery->chunkById(200, function ($rows) use ($handle, $opened, $clicked, $audience, $export, &$processed, &$written) {
            $contactIds = $rows->pluck('contact_id')->filter()->unique()->values();
            $contacts = $contactIds->isEmpty()
                ? collect()
                : Contact::whereIn('id', $contactIds)->get()->keyBy('id');

            foreach ($rows as $send) {
                $processed++;
                $email = strtolower((string) $send->email);
                $isOpened = isset($opened[$email]);
                $isClicked = isset($clicked[$email]);

                if ($audience === 'openers' && ! $isOpened) {
                    continue;
                }
                if ($audience === 'clickers' && ! $isClicked) {
                    continue;
                }
                if ($audience === 'non_openers' && $isOpened) {
                    continue;
                }

                $contact = $send->contact_id ? $contacts->get($send->contact_id) : null;
                fputcsv($handle, [
                    $send->email,
                    $contact?->first_name,
                    $contact?->last_name,
                    $send->status,
                    optional($send->sent_at)?->toIso8601String(),
                    $isOpened ? '1' : '0',
                    $isClicked ? '1' : '0',
                ]);
                $written++;
            }
            $export->update(['processed_rows' => $processed, 'total_rows' => max((int) $export->total_rows, $processed)]);
        });

        fclose($handle);
        $export->update(['total_rows' => $written]);
        $this->markCompleted($export, $written);
    }

    /**
     * @return array{0: array<string, true>, 1: array<string, true>}
     */
    private function engagementMaps(?int $campaignId): array
    {
        if (! $campaignId) {
            return [[], []];
        }

        $opened = EmailEngagementEvent::query()
            ->where('sendable_type', 'campaign')
            ->where('sendable_id', $campaignId)
            ->where('event_type', 'open')
            ->distinct()
            ->pluck('email')
            ->mapWithKeys(fn ($e) => [strtolower((string) $e) => true])
            ->all();

        $clicked = EmailEngagementEvent::query()
            ->where('sendable_type', 'campaign')
            ->where('sendable_id', $campaignId)
            ->where('event_type', 'click')
            ->distinct()
            ->pluck('email')
            ->mapWithKeys(fn ($e) => [strtolower((string) $e) => true])
            ->all();

        return [$opened, $clicked];
    }

    /** @return resource */
    private function openCsv(AssistantExport $export)
    {
        $absolute = Storage::disk('local')->path($export->file_path);
        $dir = dirname($absolute);
        if (! is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        $handle = fopen($absolute, 'w');
        if ($handle === false) {
            throw new \RuntimeException('Could not open export file for writing.');
        }

        return $handle;
    }

    private function markCompleted(AssistantExport $export, int $processed): void
    {
        $export->update([
            'status' => 'completed',
            'processed_rows' => $processed,
            'completed_at' => now(),
        ]);
    }
}
