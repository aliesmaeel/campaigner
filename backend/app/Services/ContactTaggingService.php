<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\ContactTag;

class ContactTaggingService
{
    public function __construct(
        private WorkflowTriggerService $workflows,
    ) {}

    /**
     * Attach tags; emit tag_added only for newly attached IDs.
     *
     * @param  list<int>  $tagIds
     * @return list<int> newly attached tag IDs
     */
    public function attach(Contact $contact, array $tagIds, ?int $suppressWorkflowId = null): array
    {
        $tagIds = $this->normalizeIds($tagIds);
        if ($tagIds === []) {
            return [];
        }

        $existing = $contact->tags()->whereIn('contact_tags.id', $tagIds)->pluck('contact_tags.id')->all();
        $existingMap = array_fill_keys(array_map('intval', $existing), true);
        $newIds = array_values(array_filter($tagIds, fn (int $id) => ! isset($existingMap[$id])));

        if ($newIds === []) {
            return [];
        }

        $contact->tags()->syncWithoutDetaching($newIds);

        foreach ($newIds as $tagId) {
            $this->workflows->dispatch(
                (int) $contact->workspace_id,
                'tag_added',
                (int) $contact->id,
                ['tag_id' => $tagId],
                $suppressWorkflowId,
            );
        }

        return $newIds;
    }

    /**
     * Replace all tags; emit tag_added for newly attached IDs only.
     *
     * @param  list<int>  $tagIds
     * @return list<int> newly attached tag IDs
     */
    public function sync(Contact $contact, array $tagIds, ?int $suppressWorkflowId = null): array
    {
        $tagIds = $this->normalizeIds($tagIds);
        $before = $contact->tags()->pluck('contact_tags.id')->map(fn ($id) => (int) $id)->all();
        $beforeMap = array_fill_keys($before, true);

        $contact->tags()->sync($tagIds);

        $newIds = array_values(array_filter($tagIds, fn (int $id) => ! isset($beforeMap[$id])));

        foreach ($newIds as $tagId) {
            $this->workflows->dispatch(
                (int) $contact->workspace_id,
                'tag_added',
                (int) $contact->id,
                ['tag_id' => $tagId],
                $suppressWorkflowId,
            );
        }

        return $newIds;
    }

    /**
     * @param  list<int>  $tagIds
     */
    public function detach(Contact $contact, array $tagIds): void
    {
        $tagIds = $this->normalizeIds($tagIds);
        if ($tagIds === []) {
            return;
        }

        $contact->tags()->detach($tagIds);
    }

    /**
     * Resolve tag names to IDs (firstOrCreate) then attach.
     *
     * @param  list<string>  $names
     * @return list<int> newly attached tag IDs
     */
    public function attachByNames(Contact $contact, int $workspaceId, array $names, ?int $suppressWorkflowId = null): array
    {
        $tagIds = [];
        foreach ($names as $name) {
            $tag = trim((string) $name);
            if ($tag === '' || mb_strlen($tag) > 100) {
                continue;
            }
            $model = ContactTag::firstOrCreate(
                ['workspace_id' => $workspaceId, 'name' => $tag],
                ['color' => '#6366f1'],
            );
            $tagIds[] = (int) $model->id;
        }

        return $this->attach($contact, $tagIds, $suppressWorkflowId);
    }

    /**
     * @param  list<mixed>  $tagIds
     * @return list<int>
     */
    private function normalizeIds(array $tagIds): array
    {
        $out = [];
        $seen = [];
        foreach ($tagIds as $id) {
            $id = (int) $id;
            if ($id <= 0 || isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            $out[] = $id;
        }

        return $out;
    }
}
