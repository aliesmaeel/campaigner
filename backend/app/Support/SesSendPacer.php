<?php

namespace App\Support;

use App\Services\SesQuotaService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;

/**
 * Shared Redis token-bucket so parallel blast chunk workers stay under SES MaxSendRate.
 */
class SesSendPacer
{
    private const REDIS_KEY = 'ses:send_tokens';

    private const RATE_CACHE_KEY = 'ses:max_send_rate';

    private float $maxPerSecond;

    public function __construct(?float $maxPerSecond = null)
    {
        $this->maxPerSecond = max(0.5, $maxPerSecond ?? $this->resolveMaxSendRate());
    }

    public function maxPerSecond(): float
    {
        return $this->maxPerSecond;
    }

    /**
     * Read the paced SES rate from cache only (no AWS call).
     * Safe for hot list endpoints while workers are sending.
     */
    public static function cachedMaxPerSecond(): float
    {
        $fallback = 12.0;

        try {
            $rate = Cache::get(self::RATE_CACHE_KEY);
        } catch (\Throwable) {
            return $fallback;
        }

        if ($rate === null || (float) $rate <= 0) {
            return $fallback;
        }

        return max(0.5, (float) $rate * 0.95);
    }

    /**
     * Block until one send token is available, then consume it.
     */
    public function wait(): void
    {
        $max = $this->maxPerSecond;
        $key = self::REDIS_KEY;

        for ($attempt = 0; $attempt < 600; $attempt++) {
            try {
                $allowed = (int) Redis::eval(
                    <<<'LUA'
                    local key = KEYS[1]
                    local max_rate = tonumber(ARGV[1])
                    local now = tonumber(ARGV[2])

                    local data = redis.call('HMGET', key, 'tokens', 'updated_at')
                    local tokens = tonumber(data[1])
                    local updated_at = tonumber(data[2])

                    if tokens == nil then
                        tokens = max_rate
                        updated_at = now
                    end

                    local elapsed = math.max(0, now - updated_at)
                    tokens = math.min(max_rate, tokens + (elapsed * max_rate))

                    if tokens >= 1 then
                        tokens = tokens - 1
                        redis.call('HMSET', key, 'tokens', tokens, 'updated_at', now)
                        redis.call('EXPIRE', key, 10)
                        return 1
                    end

                    redis.call('HMSET', key, 'tokens', tokens, 'updated_at', now)
                    redis.call('EXPIRE', key, 10)
                    return 0
                    LUA,
                    1,
                    $key,
                    (string) $max,
                    (string) microtime(true),
                );

                if ($allowed === 1) {
                    return;
                }
            } catch (\Throwable $e) {
                Log::warning('SES send pacer Redis failed; allowing send without wait', [
                    'error' => $e->getMessage(),
                ]);

                return;
            }

            usleep(50_000);
        }
    }

    private function resolveMaxSendRate(): float
    {
        $fallback = 12.0;

        try {
            $rate = (float) Cache::remember(self::RATE_CACHE_KEY, 300, function () {
                $quota = app(SesQuotaService::class)->quota();

                return (float) ($quota['max_send_rate'] ?? 0);
            });
        } catch (\Throwable $e) {
            Log::warning('SES MaxSendRate lookup failed; using fallback pace', [
                'error' => $e->getMessage(),
            ]);

            return $fallback;
        }

        if ($rate <= 0) {
            return $fallback;
        }

        return max(0.5, $rate * 0.95);
    }
}
