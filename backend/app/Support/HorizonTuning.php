<?php

namespace App\Support;

use App\Models\PlatformSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * Super-admin overrides for Horizon supervisor sizing.
 *
 * config/horizon.php stays the source of the shipped defaults; anything saved
 * here is layered on top at provider boot so the values can be tuned from the
 * admin panel without a code deploy. Horizon reads its config once, when the
 * master process boots — a saved change only takes effect after
 * `horizon:terminate` (the process manager then restarts the master).
 */
class HorizonTuning
{
    public const KEY = 'horizon_tuning';

    public const CACHE_KEY = 'platform_settings.horizon_tuning';

    /** Supervisors that may be tuned from the admin panel. */
    public const SUPERVISORS = ['supervisor-default', 'supervisor-mail'];

    /** Guard rails — a typo in the admin form must not be able to OOM the box. */
    public const MAX_PROCESSES_CEILING = 32;

    public const MEMORY_CEILING_MB = 1024;

    /**
     * Shipped config values for the current environment, before any override.
     *
     * @return array<string, array{maxProcesses: int, memory: int, nice: int}>
     */
    public static function configDefaults(): array
    {
        $env = config('app.env', 'production');
        $out = [];

        foreach (self::SUPERVISORS as $name) {
            $base = (array) config("horizon.defaults.{$name}", []);
            $envOverride = (array) config("horizon.environments.{$env}.{$name}", []);
            $merged = array_merge($base, $envOverride);

            $out[$name] = [
                'maxProcesses' => (int) ($merged['maxProcesses'] ?? 1),
                'memory' => (int) ($merged['memory'] ?? 128),
                'nice' => (int) ($merged['nice'] ?? 0),
            ];
        }

        return $out;
    }

    /**
     * Effective settings: shipped defaults with any saved override applied.
     *
     * @return array<string, array{maxProcesses: int, memory: int, nice: int}>
     */
    public static function get(): array
    {
        $defaults = self::configDefaults();

        return Cache::remember(self::CACHE_KEY, 60, static function () use ($defaults) {
            $stored = self::readStored();
            if ($stored === null) {
                return $defaults;
            }

            $out = [];
            foreach ($defaults as $name => $values) {
                $out[$name] = self::normalizeOne(array_merge($values, (array) ($stored[$name] ?? [])));
            }

            return $out;
        });
    }

    /**
     * @param  array<string, array<string, mixed>>  $input
     * @return array<string, array{maxProcesses: int, memory: int, nice: int}>
     */
    public static function update(array $input): array
    {
        $defaults = self::configDefaults();
        $normalized = [];

        foreach ($defaults as $name => $values) {
            $normalized[$name] = self::normalizeOne(array_merge($values, (array) ($input[$name] ?? [])));
        }

        PlatformSetting::query()->updateOrCreate(
            ['key' => self::KEY],
            ['value' => $normalized],
        );

        Cache::forget(self::CACHE_KEY);

        return $normalized;
    }

    /**
     * Drop the override row so config/horizon.php is authoritative again.
     *
     * @return array<string, array{maxProcesses: int, memory: int, nice: int}>
     */
    public static function forget(): array
    {
        PlatformSetting::query()->whereKey(self::KEY)->delete();
        Cache::forget(self::CACHE_KEY);

        return self::configDefaults();
    }

    /**
     * True when the running Horizon master predates the newest saved change,
     * i.e. the admin still needs to hit Apply.
     */
    public static function savedAt(): ?string
    {
        $row = self::settingRow();

        return $row?->updated_at?->toIso8601String();
    }

    /**
     * Layer saved overrides onto the live config. Called from
     * HorizonServiceProvider::boot() so the Horizon master picks them up.
     */
    public static function applyToConfig(): void
    {
        $stored = self::readStored();
        if ($stored === null) {
            return;
        }

        $env = config('app.env', 'production');

        foreach (self::SUPERVISORS as $name) {
            $override = $stored[$name] ?? null;
            if (!is_array($override)) {
                continue;
            }

            $current = (array) config("horizon.environments.{$env}.{$name}", []);
            config([
                "horizon.environments.{$env}.{$name}" => array_merge($current, self::normalizeOne(
                    array_merge(self::configDefaults()[$name], $override)
                )),
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array{maxProcesses: int, memory: int, nice: int}
     */
    public static function normalizeOne(array $values): array
    {
        return [
            'maxProcesses' => max(1, min(self::MAX_PROCESSES_CEILING, (int) ($values['maxProcesses'] ?? 1))),
            'memory' => max(64, min(self::MEMORY_CEILING_MB, (int) ($values['memory'] ?? 128))),
            // Higher nice = lower priority. Positive values let PHP-FPM win the
            // CPU while a blast is running, which keeps the site responsive.
            'nice' => max(0, min(19, (int) ($values['nice'] ?? 0))),
        ];
    }

    /**
     * @return array<string, array<string, mixed>>|null
     */
    private static function readStored(): ?array
    {
        $row = self::settingRow();

        return is_array($row?->value) ? $row->value : null;
    }

    private static function settingRow(): ?PlatformSetting
    {
        // Runs during provider boot, so it must survive a missing database
        // (fresh clone, `migrate:fresh`, config caching in CI).
        try {
            if (!Schema::hasTable('platform_settings')) {
                return null;
            }

            return PlatformSetting::query()->find(self::KEY);
        } catch (\Throwable) {
            return null;
        }
    }
}
