<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\Cache;

/**
 * Remembers the last engagement answer (e.g. non-openers) for follow-ups
 * like “create a segment for them”.
 */
class AssistantReportContext
{
    private const TTL_SECONDS = 1800;

    public static function key(Workspace $workspace, User $user): string
    {
        return "assistant_report_ctx:{$workspace->id}:{$user->id}";
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public static function put(Workspace $workspace, User $user, array $payload): void
    {
        Cache::put(self::key($workspace, $user), $payload, self::TTL_SECONDS);
    }

    /**
     * @return array<string, mixed>|null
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
