<?php

namespace App\Jobs;

use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\ContactTransfer;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ProcessContactTransfer implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;
    public int $tries = 1;

    public function __construct(public ContactTransfer $transfer)
    {
    }

    public function handle(): void
    {
        try {
            $this->transfer->update([
                'status' => 'processing',
                'started_at' => now(),
            ]);

            $sourceId = $this->transfer->source_workspace_id;
            $targetId = $this->transfer->target_workspace_id;

            $query = Contact::where('workspace_id', $sourceId);

            if (! $this->transfer->transfer_all) {
                $ids = $this->transfer->contact_ids ?? [];
                $query->whereIn('id', $ids);
            }

            $transferred = 0;
            $merged = 0;
            $skipped = 0;
            $failed = 0;
            $processed = 0;
            $errors = [];

            $query->with('tags')->orderBy('id')->chunkById(100, function ($contacts) use (
                $targetId,
                &$transferred,
                &$merged,
                &$skipped,
                &$failed,
                &$processed,
                &$errors,
            ) {
                foreach ($contacts as $contact) {
                    $processed++;

                    try {
                        $result = $this->transferContact($contact, $targetId);

                        match ($result) {
                            'transferred' => $transferred++,
                            'merged' => $merged++,
                            'skipped' => $skipped++,
                            default => null,
                        };
                    } catch (\Throwable $e) {
                        $failed++;
                        $errors[] = [
                            'contact_id' => $contact->id,
                            'email' => $contact->email,
                            'error' => $e->getMessage(),
                        ];
                    }

                    if ($processed % 50 === 0) {
                        $this->updateProgress($processed, $transferred, $merged, $skipped, $failed, $errors);
                    }
                }

                $this->updateProgress($processed, $transferred, $merged, $skipped, $failed, $errors);
            });

            $this->transfer->update([
                'status' => 'completed',
                'processed_contacts' => $processed,
                'transferred_count' => $transferred,
                'merged_count' => $merged,
                'skipped_count' => $skipped,
                'failed_count' => $failed,
                'errors' => $errors,
                'completed_at' => now(),
            ]);

            Log::info('Contact transfer completed', [
                'transfer_id' => $this->transfer->id,
                'transferred' => $transferred,
                'merged' => $merged,
                'skipped' => $skipped,
                'failed' => $failed,
            ]);
        } catch (\Throwable $e) {
            $this->transfer->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
                'completed_at' => now(),
            ]);

            Log::error('Contact transfer failed', [
                'transfer_id' => $this->transfer->id,
                'error' => $e->getMessage(),
            ]);

            throw $e;
        }
    }

    private function transferContact(Contact $contact, int $targetWorkspaceId): string
    {
        return DB::transaction(function () use ($contact, $targetWorkspaceId) {
            $contact->refresh();
            $contact->load('tags');

            if ($contact->workspace_id !== $this->transfer->source_workspace_id) {
                return 'skipped';
            }

            $sourceTags = $this->transfer->preserve_tags ? $contact->tags : collect();
            $existing = Contact::where('workspace_id', $targetWorkspaceId)
                ->where('email', $contact->email)
                ->first();

            if ($existing) {
                if ($this->transfer->on_duplicate === 'skip') {
                    return 'skipped';
                }

                $this->mergeContactData($existing, $contact);

                if ($this->transfer->preserve_tags && $sourceTags->isNotEmpty()) {
                    $this->attachTags($existing, $targetWorkspaceId, $sourceTags);
                }

                $contact->tags()->detach();
                $contact->delete();

                return 'merged';
            }

            $contact->tags()->detach();
            $contact->update(['workspace_id' => $targetWorkspaceId]);

            if ($this->transfer->preserve_tags && $sourceTags->isNotEmpty()) {
                $this->attachTags($contact, $targetWorkspaceId, $sourceTags);
            }

            return 'transferred';
        });
    }

    private function mergeContactData(Contact $target, Contact $source): void
    {
        $fields = array_filter(
            $source->only(['first_name', 'last_name', 'phone', 'date_of_birth', 'notes']),
            fn ($value) => $value !== null && $value !== ''
        );

        if (! empty($fields)) {
            $target->update($fields);
        }

        if (! empty($source->custom_fields)) {
            $target->update([
                'custom_fields' => array_merge($target->custom_fields ?? [], $source->custom_fields ?? []),
            ]);
        }
    }

    /**
     * @param  Collection<int, ContactTag>  $tags
     */
    private function attachTags(Contact $contact, int $workspaceId, Collection $tags): void
    {
        $tagIds = [];

        foreach ($tags as $tag) {
            $newTag = ContactTag::firstOrCreate(
                [
                    'workspace_id' => $workspaceId,
                    'name' => $tag->name,
                ],
                ['color' => $tag->color ?? '#6366f1']
            );
            $tagIds[] = $newTag->id;
        }

        $contact->tags()->syncWithoutDetaching($tagIds);
    }

    private function updateProgress(
        int $processed,
        int $transferred,
        int $merged,
        int $skipped,
        int $failed,
        array $errors,
    ): void {
        $this->transfer->update([
            'processed_contacts' => $processed,
            'transferred_count' => $transferred,
            'merged_count' => $merged,
            'skipped_count' => $skipped,
            'failed_count' => $failed,
            'errors' => $errors,
        ]);
    }
}
