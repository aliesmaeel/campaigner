<?php

namespace App\Services;

use App\Models\FormSubmissionBlock;
use App\Models\WorkspaceApiKey;
use Illuminate\Support\Facades\Cache;

class RateLimitService
{
    private const PREFIX = 'rate_limit:';
    private const EMAIL_WINDOW = 86400;
    private const IP_WINDOW = 3600;
    private const API_KEY_WINDOW = 86400;
    private const EMAIL_LIMIT = 5;
    private const IP_LIMIT = 100;

    /**
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    public function checkLimits(string $email, string $ipAddress, WorkspaceApiKey $apiKey): array
    {
        $emailCheck = $this->checkEmailLimit($email, $apiKey->workspace_id);
        if (! $emailCheck['allowed']) {
            return $emailCheck;
        }

        if (! $this->isWhitelistedIp($ipAddress, $apiKey)) {
            $ipCheck = $this->checkIpLimit($ipAddress, $apiKey->workspace_id);
            if (! $ipCheck['allowed']) {
                return $ipCheck;
            }
        }

        $keyCheck = $this->checkApiKeyLimit($apiKey);
        if (! $keyCheck['allowed']) {
            return $keyCheck;
        }

        return ['allowed' => true];
    }

    /**
     * Email + IP limits for landing pages (no API key).
     *
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    public function checkWorkspaceLimits(string $email, string $ipAddress, int $workspaceId): array
    {
        $emailCheck = $this->checkEmailLimit($email, $workspaceId);
        if (! $emailCheck['allowed']) {
            return $emailCheck;
        }

        $ipCheck = $this->checkIpLimit($ipAddress, $workspaceId);
        if (! $ipCheck['allowed']) {
            return $ipCheck;
        }

        return ['allowed' => true];
    }

    /**
     * @param  array<string, mixed>  $requestData
     */
    public function logBlock(
        int $workspaceId,
        string $reason,
        string $blockedValue,
        array $requestData,
        string $ipAddress,
    ): void {
        FormSubmissionBlock::create([
            'workspace_id' => $workspaceId,
            'block_reason' => $reason,
            'blocked_value' => $blockedValue,
            'request_data' => array_merge($requestData, ['ip_address' => $ipAddress]),
            'http_status' => '429',
            'blocked_at' => now(),
        ]);
    }

    /**
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    private function checkEmailLimit(string $email, int $workspaceId): array
    {
        return $this->incrementAndCheck(
            self::PREFIX . "email:{$workspaceId}:{$email}",
            self::EMAIL_LIMIT,
            self::EMAIL_WINDOW,
            'email',
            now()->addSeconds(self::EMAIL_WINDOW),
        );
    }

    /**
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    private function checkIpLimit(string $ipAddress, int $workspaceId): array
    {
        return $this->incrementAndCheck(
            self::PREFIX . "ip:{$workspaceId}:{$ipAddress}",
            self::IP_LIMIT,
            self::IP_WINDOW,
            'ip',
            now()->addSeconds(self::IP_WINDOW),
        );
    }

    /**
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    private function checkApiKeyLimit(WorkspaceApiKey $apiKey): array
    {
        if ($apiKey->bypass_rate_limiting) {
            return ['allowed' => true];
        }

        return $this->incrementAndCheck(
            self::PREFIX . "api_key:{$apiKey->id}",
            $apiKey->rate_limit_daily,
            self::API_KEY_WINDOW,
            'api_key',
            now()->addSeconds(self::API_KEY_WINDOW),
        );
    }

    /**
     * @return array{allowed: bool, reason?: string, current?: int, limit?: int, reset_at?: \Illuminate\Support\Carbon}
     */
    private function incrementAndCheck(
        string $key,
        int $limit,
        int $windowSeconds,
        string $reason,
        \Illuminate\Support\Carbon $resetAt,
    ): array {
        $current = (int) Cache::get($key, 0);

        if ($current >= $limit) {
            return [
                'allowed' => false,
                'reason' => $reason,
                'current' => $current,
                'limit' => $limit,
                'reset_at' => $resetAt,
            ];
        }

        Cache::put($key, $current + 1, $windowSeconds);

        return ['allowed' => true];
    }

    private function isWhitelistedIp(string $ipAddress, WorkspaceApiKey $apiKey): bool
    {
        $whitelist = $apiKey->whitelisted_ips ?? [];

        foreach ($whitelist as $pattern) {
            if ($this->ipMatches($ipAddress, (string) $pattern)) {
                return true;
            }
        }

        return false;
    }

    private function ipMatches(string $ip, string $pattern): bool
    {
        if ($ip === $pattern) {
            return true;
        }

        if (! str_contains($pattern, '/')) {
            return false;
        }

        [$subnet, $bits] = explode('/', $pattern, 2);
        $bits = (int) $bits;

        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false
            || filter_var($subnet, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false) {
            return false;
        }

        $ipLong = ip2long($ip);
        $subnetLong = ip2long($subnet);
        $mask = -1 << (32 - $bits);

        return ($ipLong & $mask) === ($subnetLong & $mask);
    }
}
