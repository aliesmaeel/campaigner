<?php

namespace App\Support;

use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\Segment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SegmentRuleEvaluator
{
    public const EVENT_OPEN = 'open';
    public const EVENT_CLICK = 'click';

    public const OPERATOR_DID = 'did';
    public const OPERATOR_DID_NOT = 'did_not';
    public const OPERATOR_NEVER = 'never';
    public const OPERATOR_HAS_ANY = 'has_any';

    /**
     * Built-in rules for contacts who received a campaign but did not open it.
     * Recipient-scoped (requires an email_sends row), unlike bare did_not + open.
     *
     * @return array{match: string, conditions: list<array<string, mixed>>}
     */
    public static function nonOpenersRules(int $campaignId): array
    {
        return self::campaignAudienceRules($campaignId, 'non_openers');
    }

    /**
     * Built-in campaign audience rules (received + optional open/click engagement).
     *
     * @param  'received'|'not_received'|'openers'|'non_openers'|'clickers'|'non_clickers'  $audience
     * @return array{match: string, conditions: list<array<string, mixed>>}
     */
    public static function campaignAudienceRules(int $campaignId, string $audience, ?int $withinDays = null): array
    {
        if ($audience === 'not_received') {
            return [
                'match' => 'all',
                'conditions' => [[
                    'type' => 'campaign_received',
                    'campaign_id' => $campaignId,
                    'operator' => self::OPERATOR_DID_NOT,
                ]],
            ];
        }

        $conditions = [
            [
                'type' => 'campaign_received',
                'campaign_id' => $campaignId,
                'operator' => self::OPERATOR_DID,
            ],
        ];

        $engagement = match ($audience) {
            'received' => null,
            'openers' => ['event' => self::EVENT_OPEN, 'operator' => self::OPERATOR_DID],
            'non_openers' => ['event' => self::EVENT_OPEN, 'operator' => self::OPERATOR_DID_NOT],
            'clickers' => ['event' => self::EVENT_CLICK, 'operator' => self::OPERATOR_DID],
            'non_clickers' => ['event' => self::EVENT_CLICK, 'operator' => self::OPERATOR_DID_NOT],
            default => throw ValidationException::withMessages([
                'audience' => 'Unknown campaign audience type.',
            ]),
        };

        if ($engagement !== null) {
            $condition = [
                'type' => 'campaign_engagement',
                'campaign_id' => $campaignId,
                'event' => $engagement['event'],
                'operator' => $engagement['operator'],
            ];
            if ($withinDays !== null && $engagement['operator'] === self::OPERATOR_DID) {
                $condition['within_days'] = $withinDays;
            }
            $conditions[] = $condition;
        }

        return [
            'match' => 'all',
            'conditions' => $conditions,
        ];
    }

    /**
     * Validate and normalize a rules tree. Throws ValidationException on failure.
     *
     * @param  array<string, mixed>  $rules
     * @return array{match: string, conditions: list<array<string, mixed>>}
     */
    public static function validate(array $rules, int $workspaceId): array
    {
        $match = $rules['match'] ?? null;
        if (!in_array($match, ['all', 'any'], true)) {
            throw ValidationException::withMessages([
                'rules.match' => 'Match must be "all" or "any".',
            ]);
        }

        $conditions = $rules['conditions'] ?? null;
        if (!is_array($conditions) || $conditions === []) {
            throw ValidationException::withMessages([
                'rules.conditions' => 'At least one condition is required.',
            ]);
        }

        if (count($conditions) > Segment::MAX_CONDITIONS) {
            throw ValidationException::withMessages([
                'rules.conditions' => 'A segment may have at most ' . Segment::MAX_CONDITIONS . ' conditions.',
            ]);
        }

        $normalized = [];
        foreach (array_values($conditions) as $i => $condition) {
            if (!is_array($condition)) {
                throw ValidationException::withMessages([
                    "rules.conditions.{$i}" => 'Each condition must be an object.',
                ]);
            }
            $normalized[] = self::normalizeCondition($condition, $workspaceId, $i);
        }

        return [
            'match' => $match,
            'conditions' => $normalized,
        ];
    }

    /**
     * Whether a single contact matches the given rules tree.
     *
     * @param  array{match: string, conditions: list<array<string, mixed>>}|array<string, mixed>  $rules
     */
    public static function contactMatches(Contact $contact, array $rules, ?int $workspaceId = null): bool
    {
        $workspaceId = $workspaceId ?? (int) $contact->workspace_id;

        return Contact::query()
            ->whereKey($contact->id)
            ->where('workspace_id', $workspaceId)
            ->tap(fn (Builder $q) => self::apply($q, $rules, $workspaceId))
            ->exists();
    }

    /**
     * Apply segment rules to an eligible-contact query (workspace/active/subscribed already applied).
     *
     * @param  array{match: string, conditions: list<array<string, mixed>>}|array<string, mixed>  $rules
     */
    public static function apply(Builder $query, array $rules, int $workspaceId): Builder
    {
        $match = $rules['match'] ?? 'all';
        $conditions = $rules['conditions'] ?? [];
        if (!is_array($conditions) || $conditions === []) {
            // Impossible audience — empty rules should match nobody.
            return $query->whereRaw('1 = 0');
        }

        $method = $match === 'any' ? 'orWhere' : 'where';

        return $query->where(function (Builder $outer) use ($conditions, $workspaceId, $method) {
            foreach ($conditions as $condition) {
                if (!is_array($condition)) {
                    continue;
                }
                $outer->{$method}(function (Builder $inner) use ($condition, $workspaceId) {
                    self::applyCondition($inner, $condition, $workspaceId);
                });
            }
        });
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeCondition(array $condition, int $workspaceId, int $index): array
    {
        $type = $condition['type'] ?? null;
        $prefix = "rules.conditions.{$index}";

        return match ($type) {
            'campaign_engagement' => self::normalizeCampaignEngagement($condition, $workspaceId, $prefix),
            'campaign_received' => self::normalizeCampaignReceived($condition, $workspaceId, $prefix),
            'engagement_window' => self::normalizeEngagementWindow($condition, $prefix),
            'subscribed' => self::normalizeSubscribed($condition, $prefix),
            'tag' => self::normalizeTag($condition, $workspaceId, $prefix),
            default => throw ValidationException::withMessages([
                "{$prefix}.type" => 'Unknown condition type.',
            ]),
        };
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeCampaignReceived(array $condition, int $workspaceId, string $prefix): array
    {
        $campaignId = isset($condition['campaign_id']) ? (int) $condition['campaign_id'] : 0;
        $operator = $condition['operator'] ?? self::OPERATOR_DID;

        if ($campaignId <= 0) {
            throw ValidationException::withMessages([
                "{$prefix}.campaign_id" => 'A campaign is required.',
            ]);
        }

        if (!in_array($operator, [self::OPERATOR_DID, self::OPERATOR_DID_NOT], true)) {
            throw ValidationException::withMessages([
                "{$prefix}.operator" => 'Operator must be did or did_not.',
            ]);
        }

        $exists = DB::table('campaigns')
            ->where('id', $campaignId)
            ->where('workspace_id', $workspaceId)
            ->where('is_test', false)
            ->exists();

        if (!$exists) {
            throw ValidationException::withMessages([
                "{$prefix}.campaign_id" => 'Campaign not found in this workspace.',
            ]);
        }

        return [
            'type' => 'campaign_received',
            'campaign_id' => $campaignId,
            'operator' => $operator,
        ];
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeCampaignEngagement(array $condition, int $workspaceId, string $prefix): array
    {
        $event = $condition['event'] ?? null;
        $operator = $condition['operator'] ?? null;
        $campaignId = isset($condition['campaign_id']) ? (int) $condition['campaign_id'] : 0;

        if (!in_array($event, [self::EVENT_OPEN, self::EVENT_CLICK], true)) {
            throw ValidationException::withMessages([
                "{$prefix}.event" => 'Event must be open or click.',
            ]);
        }
        if (!in_array($operator, [self::OPERATOR_DID, self::OPERATOR_DID_NOT], true)) {
            throw ValidationException::withMessages([
                "{$prefix}.operator" => 'Operator must be did or did_not.',
            ]);
        }
        if ($campaignId <= 0) {
            throw ValidationException::withMessages([
                "{$prefix}.campaign_id" => 'A campaign is required.',
            ]);
        }

        $exists = DB::table('campaigns')
            ->where('id', $campaignId)
            ->where('workspace_id', $workspaceId)
            ->where('is_test', false)
            ->exists();

        if (!$exists) {
            throw ValidationException::withMessages([
                "{$prefix}.campaign_id" => 'Campaign not found in this workspace.',
            ]);
        }

        return [
            'type' => 'campaign_engagement',
            'campaign_id' => $campaignId,
            'event' => $event,
            'operator' => $operator,
            ...((isset($condition['within_days']) && $operator === self::OPERATOR_DID)
                ? ['within_days' => self::normalizeWithinDays($condition['within_days'], $prefix)]
                : []),
        ];
    }

    private static function normalizeWithinDays(mixed $value, string $prefix): int
    {
        $withinDays = is_numeric($value) ? (int) $value : 0;
        if ($withinDays < 1 || $withinDays > 3650) {
            throw ValidationException::withMessages([
                "{$prefix}.within_days" => 'within_days must be between 1 and 3650.',
            ]);
        }

        return $withinDays;
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeEngagementWindow(array $condition, string $prefix): array
    {
        $event = $condition['event'] ?? null;
        $operator = $condition['operator'] ?? null;
        $withinDays = isset($condition['within_days']) ? (int) $condition['within_days'] : null;

        if (!in_array($event, [self::EVENT_OPEN, self::EVENT_CLICK], true)) {
            throw ValidationException::withMessages([
                "{$prefix}.event" => 'Event must be open or click.',
            ]);
        }
        if (!in_array($operator, [self::OPERATOR_DID, self::OPERATOR_NEVER], true)) {
            throw ValidationException::withMessages([
                "{$prefix}.operator" => 'Operator must be did or never.',
            ]);
        }

        if ($operator === self::OPERATOR_DID) {
            $withinDays = self::normalizeWithinDays($withinDays, $prefix);
        }

        $normalized = [
            'type' => 'engagement_window',
            'event' => $event,
            'operator' => $operator,
        ];

        if ($operator === self::OPERATOR_DID) {
            $normalized['within_days'] = $withinDays;
        }

        return $normalized;
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeSubscribed(array $condition, string $prefix): array
    {
        $withinDays = isset($condition['within_days']) ? (int) $condition['within_days'] : 0;
        if ($withinDays < 1 || $withinDays > 3650) {
            throw ValidationException::withMessages([
                "{$prefix}.within_days" => 'within_days must be between 1 and 3650.',
            ]);
        }

        return [
            'type' => 'subscribed',
            'within_days' => $withinDays,
        ];
    }

    /**
     * @param  array<string, mixed>  $condition
     * @return array<string, mixed>
     */
    private static function normalizeTag(array $condition, int $workspaceId, string $prefix): array
    {
        $operator = $condition['operator'] ?? self::OPERATOR_HAS_ANY;
        if ($operator !== self::OPERATOR_HAS_ANY) {
            throw ValidationException::withMessages([
                "{$prefix}.operator" => 'Tag operator must be has_any.',
            ]);
        }

        $tagIds = $condition['tag_ids'] ?? null;
        if (!is_array($tagIds) || $tagIds === []) {
            throw ValidationException::withMessages([
                "{$prefix}.tag_ids" => 'Select at least one tag.',
            ]);
        }

        $tagIds = array_values(array_unique(array_map('intval', $tagIds)));
        $count = ContactTag::query()
            ->where('workspace_id', $workspaceId)
            ->whereIn('id', $tagIds)
            ->count();

        if ($count !== count($tagIds)) {
            throw ValidationException::withMessages([
                "{$prefix}.tag_ids" => 'One or more tags were not found in this workspace.',
            ]);
        }

        return [
            'type' => 'tag',
            'operator' => self::OPERATOR_HAS_ANY,
            'tag_ids' => $tagIds,
        ];
    }

    /**
     * @param  array<string, mixed>  $condition
     */
    private static function applyCondition(Builder $query, array $condition, int $workspaceId): void
    {
        match ($condition['type'] ?? null) {
            'campaign_engagement' => self::applyCampaignEngagement($query, $condition, $workspaceId),
            'campaign_received' => self::applyCampaignReceived($query, $condition),
            'engagement_window' => self::applyEngagementWindow($query, $condition, $workspaceId),
            'subscribed' => self::applySubscribed($query, $condition),
            'tag' => self::applyTag($query, $condition),
            default => $query->whereRaw('1 = 0'),
        };
    }

    /**
     * Contacts who successfully received (status=sent) the given campaign,
     * or who did not (operator=did_not). Failed sends do not count as received.
     *
     * @param  array<string, mixed>  $condition
     */
    private static function applyCampaignReceived(Builder $query, array $condition): void
    {
        $campaignId = (int) ($condition['campaign_id'] ?? 0);
        $callback = function ($sub) use ($campaignId) {
            $sub->select(DB::raw(1))
                ->from('email_sends')
                ->whereColumn('email_sends.contact_id', 'contacts.id')
                ->where('email_sends.sendable_type', 'campaign')
                ->where('email_sends.sendable_id', $campaignId)
                ->where('email_sends.status', 'sent');
        };

        if (($condition['operator'] ?? self::OPERATOR_DID) === self::OPERATOR_DID_NOT) {
            $query->whereNotExists($callback);

            return;
        }

        $query->whereExists($callback);
    }

    /**
     * @param  array<string, mixed>  $condition
     */
    private static function applyCampaignEngagement(Builder $query, array $condition, int $workspaceId): void
    {
        $exists = ($condition['operator'] ?? '') === self::OPERATOR_DID;
        $withinDays = isset($condition['within_days']) ? (int) $condition['within_days'] : null;

        $callback = function ($sub) use ($condition, $workspaceId, $withinDays) {
            $sub->select(DB::raw(1))
                ->from('email_engagement_events')
                ->whereColumn('email_engagement_events.contact_id', 'contacts.id')
                ->where('email_engagement_events.workspace_id', $workspaceId)
                ->where('email_engagement_events.event_type', $condition['event'])
                ->where('email_engagement_events.sendable_type', 'campaign')
                ->where('email_engagement_events.sendable_id', (int) $condition['campaign_id']);

            if ($withinDays !== null && $withinDays > 0) {
                $sub->where('email_engagement_events.occurred_at', '>=', now()->subDays($withinDays));
            }
        };

        if ($exists) {
            $query->whereExists($callback);
        } else {
            $query->whereNotExists($callback);
        }
    }

    /**
     * @param  array<string, mixed>  $condition
     */
    private static function applyEngagementWindow(Builder $query, array $condition, int $workspaceId): void
    {
        $operator = $condition['operator'] ?? '';

        if ($operator === self::OPERATOR_NEVER) {
            $query->whereNotExists(function ($sub) use ($condition, $workspaceId) {
                $sub->select(DB::raw(1))
                    ->from('email_engagement_events')
                    ->whereColumn('email_engagement_events.contact_id', 'contacts.id')
                    ->where('email_engagement_events.workspace_id', $workspaceId)
                    ->where('email_engagement_events.event_type', $condition['event']);
            });

            return;
        }

        $days = (int) ($condition['within_days'] ?? 0);
        $query->whereExists(function ($sub) use ($condition, $workspaceId, $days) {
            $sub->select(DB::raw(1))
                ->from('email_engagement_events')
                ->whereColumn('email_engagement_events.contact_id', 'contacts.id')
                ->where('email_engagement_events.workspace_id', $workspaceId)
                ->where('email_engagement_events.event_type', $condition['event'])
                ->where('email_engagement_events.occurred_at', '>=', now()->subDays($days));
        });
    }

    /**
     * @param  array<string, mixed>  $condition
     */
    private static function applySubscribed(Builder $query, array $condition): void
    {
        $days = (int) ($condition['within_days'] ?? 0);
        $query->where('subscribed_at', '>=', now()->subDays($days));
    }

    /**
     * @param  array<string, mixed>  $condition
     */
    private static function applyTag(Builder $query, array $condition): void
    {
        $tagIds = $condition['tag_ids'] ?? [];
        if (!is_array($tagIds) || $tagIds === []) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->whereHas('tags', fn ($q) => $q->whereIn('contact_tags.id', $tagIds));
    }
}
