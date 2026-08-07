<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MxToolboxLookupService
{
    public function isEnabled(): bool
    {
        return (string) config('services.mxtoolbox.api_key') !== '';
    }

    /**
     * @param  list<string>  $dkimTokens
     * @param  bool  $useCache  true = cache-only (never HTTP); false = force refresh + Cache::put
     * @return array{
     *     enabled: bool,
     *     checked_at: ?string,
     *     available: bool,
     *     pending: bool,
     *     dmarc: array,
     *     spf: array,
     *     dkim: list<array>
     * }
     */
    public function emailAuthChecks(string $domain, array $dkimTokens, bool $useCache = true): array
    {
        $domain = strtolower(rtrim($domain, '.'));

        if (!$this->isEnabled()) {
            return [
                'enabled' => false,
                'checked_at' => null,
                'available' => false,
                'pending' => false,
                'dmarc' => ['issues' => [], 'status' => 'unknown'],
                'spf' => ['issues' => [], 'status' => 'unknown'],
                'dkim' => [],
            ];
        }

        $pending = false;
        $dmarcIssues = $this->lookupIssues('dmarc', $domain, $useCache, $pending);
        if (!$useCache) {
            usleep(100_000);
        }
        $spfIssues = $this->lookupIssues('spf', $domain, $useCache, $pending);

        $dkim = [];
        $dkimAvailable = false;
        foreach ($dkimTokens as $token) {
            $token = trim((string) $token);
            if ($token === '') {
                continue;
            }

            if (! $useCache) {
                usleep(100_000);
            }

            $issues = $this->lookupIssues('dkim', $domain.':'.$token, $useCache, $pending);
            if ($issues !== null) {
                $dkimAvailable = true;
            }
            $dkim[] = [
                'selector' => $token,
                'issues' => $issues ?? [],
                'status' => $this->groupStatus($issues ?? []),
            ];
        }

        $available = $dmarcIssues !== null || $spfIssues !== null || $dkimAvailable;

        return [
            'enabled' => true,
            'checked_at' => ($pending && ! $available) ? null : now()->toIso8601String(),
            'available' => $available,
            'pending' => $useCache ? $pending : false,
            'dmarc' => [
                'issues' => $dmarcIssues ?? [],
                'status' => $this->groupStatus($dmarcIssues ?? []),
            ],
            'spf' => [
                'issues' => $spfIssues ?? [],
                'status' => $this->groupStatus($spfIssues ?? []),
            ],
            'dkim' => $dkim,
        ];
    }

    /**
     * Force-refresh all lookups for a domain (HTTP + cache write). Used by jobs/cron.
     *
     * @param  list<string>  $dkimTokens
     * @return array{enabled: bool, checked_at: ?string, available: bool, pending: bool, dmarc: array, spf: array, dkim: list<array>}
     */
    public function refreshEmailAuthChecks(string $domain, array $dkimTokens): array
    {
        return $this->emailAuthChecks($domain, $dkimTokens, useCache: false);
    }

    /**
     * @param-out bool  $pending
     * @return list<array{level: string, name: string, info: string, url: string}>|null
     */
    public function lookupIssues(string $command, string $argument, bool $useCache = true, bool &$pending = false): ?array
    {
        if (!$this->isEnabled()) {
            return null;
        }

        $cacheKey = $this->cacheKey($command, $argument);
        $seconds = (int) config('services.mxtoolbox.cache_seconds', 3600);

        if ($useCache) {
            $cached = Cache::get($cacheKey);
            if (! is_array($cached)) {
                $pending = true;

                return null;
            }

            if (! empty($cached['failed'])) {
                return null;
            }

            $issues = $cached['issues'] ?? [];

            return is_array($issues) ? $issues : [];
        }

        $response = $this->fetchLookup($command, $argument);
        if ($response === null) {
            Cache::put($cacheKey, [
                'failed' => true,
                'issues' => [],
                'fetched_at' => now()->toIso8601String(),
            ], $seconds);

            return null;
        }

        $issues = $this->parseIssues($response);
        Cache::put($cacheKey, [
            'failed' => false,
            'issues' => $issues,
            'fetched_at' => now()->toIso8601String(),
        ], $seconds);

        return $issues;
    }

    public function cacheKey(string $command, string $argument): string
    {
        return 'mxtoolbox:'.strtolower($command).':'.strtolower($argument);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function fetchLookup(string $command, string $argument): ?array
    {
        $baseUrl = rtrim((string) config('services.mxtoolbox.base_url'), '/');
        $command = strtolower(trim($command));
        $url = $baseUrl.'/lookup/'.$command.'/'.rawurlencode($argument);
        $timeout = max(1, (int) config('services.mxtoolbox.timeout', 3));
        $connectTimeout = max(1, (int) config('services.mxtoolbox.connect_timeout', 2));

        try {
            $response = Http::timeout($timeout)
                ->connectTimeout($connectTimeout)
                ->retry(0)
                ->withHeaders([
                    'Authorization' => (string) config('services.mxtoolbox.api_key'),
                ])
                ->get($url);

            if (! $response->successful()) {
                Log::warning('MxToolbox lookup failed', [
                    'command' => $command,
                    'argument' => $argument,
                    'status' => $response->status(),
                    'body' => $response->body(),
                ]);

                return null;
            }

            $data = $response->json();

            return is_array($data) ? $data : null;
        } catch (\Throwable $e) {
            Log::warning('MxToolbox lookup error', [
                'command' => $command,
                'argument' => $argument,
                'error' => $e->getMessage(),
            ]);

            return null;
        }
    }

    /**
     * @param  array<string, mixed>  $response
     * @return list<array{level: string, name: string, info: string, url: string}>
     */
    public function parseIssues(array $response): array
    {
        $issues = [];

        foreach ($this->issueBucket($response, 'Passed', 'ok') as $issue) {
            $issues[] = $issue;
        }
        foreach ($this->issueBucket($response, 'Warnings', 'warning') as $issue) {
            $issues[] = $issue;
        }
        foreach ($this->issueBucket($response, 'Failed', 'problem') as $issue) {
            $issues[] = $issue;
        }

        return $issues;
    }

    /**
     * @param  array<string, mixed>  $response
     * @return list<array{level: string, name: string, info: string, url: string}>
     */
    private function issueBucket(array $response, string $key, string $level): array
    {
        $items = $response[$key] ?? [];

        if (! is_array($items)) {
            return [];
        }

        $out = [];
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }

            $name = trim((string) ($item['Name'] ?? ''));
            if ($name === '') {
                continue;
            }

            $out[] = [
                'level' => $level,
                'name' => $name,
                'info' => trim((string) ($item['Info'] ?? '')),
                'url' => trim((string) ($item['Url'] ?? '')),
            ];
        }

        return $out;
    }

    /**
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    public function groupStatus(array $issues): string
    {
        foreach ($issues as $issue) {
            if (($issue['level'] ?? '') === 'problem') {
                return 'problem';
            }
        }

        foreach ($issues as $issue) {
            if (($issue['level'] ?? '') === 'warning') {
                return 'warning';
            }
        }

        if ($issues === []) {
            return 'unknown';
        }

        return 'ok';
    }

    /**
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    public function hasFailedNamed(array $issues, string $needle): bool
    {
        foreach ($issues as $issue) {
            if (($issue['level'] ?? '') !== 'problem') {
                continue;
            }

            if (stripos((string) ($issue['name'] ?? ''), $needle) !== false) {
                return true;
            }
        }

        return false;
    }
}
