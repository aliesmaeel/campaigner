<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\Cache;

/**
 * Short-lived pending assistant actions (e.g. multi-turn create contact).
 */
class AssistantPendingAction
{
    private const TTL_SECONDS = 1800;

    public static function key(Workspace $workspace, User $user): string
    {
        return "assistant_pending:{$workspace->id}:{$user->id}";
    }

    public static function get(Workspace $workspace, User $user): ?array
    {
        $value = Cache::get(self::key($workspace, $user));

        return is_array($value) ? $value : null;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public static function put(Workspace $workspace, User $user, array $payload): void
    {
        Cache::put(self::key($workspace, $user), $payload, self::TTL_SECONDS);
    }

    public static function clear(Workspace $workspace, User $user): void
    {
        Cache::forget(self::key($workspace, $user));
    }
}
