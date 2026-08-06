<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\ContactDivide;
use App\Models\ContactTag;
use App\Models\Workspace;
use Illuminate\Support\Facades\DB;

class ContactDivideService
{
  /** @return array<int, int> */
    public static function segmentSizes(int $totalContacts, int $segments): array
    {
        if ($segments <= 0) {
            return [];
        }

        $base = intdiv($totalContacts, $segments);
        $remainder = $totalContacts % $segments;
        $sizes = [];

        for ($i = 0; $i < $segments; $i++) {
            $sizes[] = $base + ($i < $remainder ? 1 : 0);
        }

        return $sizes;
    }

    public function preview(Workspace $workspace, int $segments): array
    {
        $total = $workspace->contacts()->count();
        $sizes = self::segmentSizes($total, $segments);

        return [
            'total_contacts' => $total,
            'segments' => $segments,
            'per_segment' => $sizes,
            'min_per_segment' => $sizes !== [] ? min($sizes) : 0,
            'max_per_segment' => $sizes !== [] ? max($sizes) : 0,
        ];
    }

    public function execute(ContactDivide $divide): void
    {
        $divide->refresh();
        $workspace = $divide->workspace;
        $prefix = trim($divide->tag_prefix);
        $segments = (int) $divide->segments;

        $contactIds = $workspace->contacts()
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $total = count($contactIds);
        $segmentBuckets = $this->splitIntoSegments($contactIds, $segments);

        $divide->update([
            'status' => 'processing',
            'total_contacts' => $total,
            'processed_contacts' => 0,
            'segment_counts' => array_map('count', $segmentBuckets),
            'started_at' => now(),
            'error' => null,
        ]);

        $this->detachPrefixTags($workspace, $prefix);

        $tags = [];
        for ($i = 1; $i <= $segments; $i++) {
            $tags[$i] = ContactTag::firstOrCreate(
                [
                    'workspace_id' => $workspace->id,
                    'name' => "{$prefix} {$i}",
                ],
                [
                    'color' => '#6366f1',
                ],
            );
        }

        $processed = 0;
        $segmentCounts = [];

        foreach ($segmentBuckets as $index => $bucket) {
            $tag = $tags[$index + 1];
            $segmentCounts[] = count($bucket);

            $tagging = app(ContactTaggingService::class);
            foreach (array_chunk($bucket, 500) as $chunk) {
                $contacts = Contact::query()->whereIn('id', $chunk)->get();
                foreach ($contacts as $contact) {
                    $tagging->attach($contact, [(int) $tag->id]);
                }
                $processed += count($chunk);
                $divide->update([
                    'processed_contacts' => $processed,
                    'segment_counts' => $segmentCounts,
                ]);
            }
        }

        $divide->update([
            'status' => 'completed',
            'processed_contacts' => $processed,
            'segment_counts' => $segmentCounts,
            'completed_at' => now(),
        ]);
    }

    /** @param list<int> $ids @return list<list<int>> */
    private function splitIntoSegments(array $ids, int $segments): array
    {
        if ($segments <= 0) {
            return [];
        }

        $total = count($ids);
        $sizes = self::segmentSizes($total, $segments);
        $result = [];
        $offset = 0;

        foreach ($sizes as $size) {
            $result[] = array_slice($ids, $offset, $size);
            $offset += $size;
        }

        return $result;
    }

    private function detachPrefixTags(Workspace $workspace, string $prefix): void
    {
        $tagIds = ContactTag::where('workspace_id', $workspace->id)
            ->where('name', 'like', $prefix . ' %')
            ->pluck('id')
            ->all();

        if ($tagIds === []) {
            return;
        }

        DB::table('contact_tag')
            ->whereIn('tag_id', $tagIds)
            ->whereIn('contact_id', function ($query) use ($workspace) {
                $query->select('id')
                    ->from('contacts')
                    ->where('workspace_id', $workspace->id);
            })
            ->delete();
    }
}
