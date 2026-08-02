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
     * @return array{enabled: bool, checked_at: ?string, available: bool, dmarc: array, spf: array, dkim: list<array>}
     */
    public function emailAuthChecks(string $domain, array $dkimTokens, bool $useCache = true): array
    {
        $domain = strtolower(rtrim($domain, '.'));

        if (!$this->isEnabled()) {
            return [
                'enabled' => false,
                'checked_at' => null,
                'available' => false,
                'dmarc' => ['issues' => [], 'status' => 'unknown'],
                'spf' => ['issues' => [], 'status' => 'unknown'],
                'dkim' => [],
            ];
        }

        $dmarcIssues = $this->lookupIssues('dmarc', $domain, $useCache);
        $spfIssues = $this->lookupIssues('spf', $domain, $useCache);

        $dkim = [];
        foreach ($dkimTokens as $token) {
            $token = trim((string) $token);
            if ($token === '') {
                continue;
            }

            $issues = $this->lookupIssues('dkim', $domain . ':' . $token, $useCache);
            $dkim[] = [
                'selector' => $token,
                'issues' => $issues ?? [],
                'status' => $this->groupStatus($issues ?? []),
            ];
        }

        $available = $dmarcIssues !== null || $spfIssues !== null;

        return [
            'enabled' => true,
            'checked_at' => now()->toIso8601String(),
            'available' => $available,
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
     * @return list<array{level: string, name: string, info: string, url: string}>|null
     */
    public function lookupIssues(string $command, string $argument, bool $useCache = true): ?array
    {
        if (!$this->isEnabled()) {
            return null;
        }

        $cacheKey = 'mxtoolbox:' . strtolower($command) . ':' . strtolower($argument);
        $seconds = (int) config('services.mxtoolbox.cache_seconds', 300);

        if (!$useCache) {
            Cache::forget($cacheKey);
        }

        return Cache::remember($cacheKey, $seconds, function () use ($command, $argument) {
            $response = $this->fetchLookup($command, $argument);

            return $response === null ? null : $this->parseIssues($response);
        });
    }

    /**
     * @return array<string, mixed>|null
     */
    private function fetchLookup(string $command, string $argument): ?array
    {
        $baseUrl = rtrim((string) config('services.mxtoolbox.base_url'), '/');
        $command = strtolower(trim($command));
        $url = $baseUrl . '/lookup/' . $command . '/' . rawurlencode($argument);

        try {
            $response = Http::timeout(15)
                ->withHeaders([
                    'Authorization' => (string) config('services.mxtoolbox.api_key'),
                ])
                ->get($url);

            if (!$response->successful()) {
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

        if (!is_array($items)) {
            return [];
        }

        $out = [];
        foreach ($items as $item) {
            if (!is_array($item)) {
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
