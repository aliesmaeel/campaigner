<?php

namespace App\Support;

use App\Models\EmailSuppression;
use App\Models\PlatformSetting;
use Illuminate\Support\Facades\Cache;

class SoftBounceSettings
{
    public const KEY = 'soft_bounce_cooldown';

    public const CACHE_KEY = 'platform_settings.soft_bounce_cooldown';

    /**
     * @return array{threshold: int, window_days: int, cooldown_days: int}
     */
    public static function defaults(): array
    {
        return [
            'threshold' => EmailSuppression::SOFT_BOUNCE_THRESHOLD,
            'window_days' => EmailSuppression::SOFT_BOUNCE_WINDOW_DAYS,
            'cooldown_days' => EmailSuppression::SOFT_BOUNCE_COOLDOWN_DAYS,
        ];
    }

    /**
     * @return array{threshold: int, window_days: int, cooldown_days: int}
     */
    public static function get(): array
    {
        return Cache::remember(self::CACHE_KEY, 60, function () {
            $row = PlatformSetting::query()->find(self::KEY);
            $defaults = self::defaults();
            if (! $row || ! is_array($row->value)) {
                return $defaults;
            }

            return self::normalize(array_merge($defaults, $row->value));
        });
    }

    /**
     * @param  array{threshold?: mixed, window_days?: mixed, cooldown_days?: mixed}  $input
     * @return array{threshold: int, window_days: int, cooldown_days: int}
     */
    public static function update(array $input): array
    {
        $normalized = self::normalize(array_merge(self::defaults(), $input));

        PlatformSetting::query()->updateOrCreate(
            ['key' => self::KEY],
            ['value' => $normalized],
        );

        Cache::forget(self::CACHE_KEY);

        return $normalized;
    }

    /**
     * @param  array<string, mixed>  $value
     * @return array{threshold: int, window_days: int, cooldown_days: int}
     */
    public static function normalize(array $value): array
    {
        return [
            'threshold' => max(1, min(100, (int) ($value['threshold'] ?? 2))),
            'window_days' => max(1, min(365, (int) ($value['window_days'] ?? 14))),
            'cooldown_days' => max(1, min(365, (int) ($value['cooldown_days'] ?? 7))),
        ];
    }
}
