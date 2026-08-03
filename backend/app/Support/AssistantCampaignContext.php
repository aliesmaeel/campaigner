<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\Cache;

/**
 * Remembers the last campaign list shown by the assistant so follow-ups
 * like “campaign number 1” can resolve to that row.
 */
class AssistantCampaignContext
{
    private const TTL_SECONDS = 1800;

    public static function key(Workspace $workspace, User $user): string
    {
        return "assistant_campaign_ctx:{$workspace->id}:{$user->id}";
    }

    /**
     * @param  list<array{id: int|string, name?: string}>  $campaigns
     */
    public static function put(Workspace $workspace, User $user, array $campaigns): void
    {
        Cache::put(self::key($workspace, $user), array_values($campaigns), self::TTL_SECONDS);
    }

    /**
     * @return list<array{id: int|string, name?: string}>|null
     */
    public static function get(Workspace $workspace, User $user): ?array
    {
        $value = Cache::get(self::key($workspace, $user));

        return is_array($value) ? $value : null;
    }

    public static function clear(Workspace $workspace, User $user): void
    {
        Cache::forget(self::key($workspace, $user));
    }
}
