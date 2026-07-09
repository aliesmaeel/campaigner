<?php

namespace App\Services;

use App\Contracts\DnsResolver;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class PublicDnsResolver implements DnsResolver
{
    private const DOH_URL = 'https://cloudflare-dns.com/dns-query';

    /** @var array<int, int> */
    private const TYPE_MAP = [
        DNS_CNAME => 5,
        DNS_TXT => 16,
    ];

    public function __construct(private PhpDnsResolver $fallback) {}

    public function lookup(string $host, int $type): array
    {
        $dohType = self::TYPE_MAP[$type] ?? null;

        if ($dohType === null) {
            return $this->fallback->lookup($host, $type);
        }

        try {
            $records = $this->queryDoh($host, $dohType, $type);

            if ($records !== []) {
                return $records;
            }
        } catch (\Throwable $e) {
            Log::warning('Public DNS lookup failed; falling back to system resolver', [
                'host' => $host,
                'type' => $type,
                'error' => $e->getMessage(),
            ]);
        }

        return $this->fallback->lookup($host, $type);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function queryDoh(string $host, int $dohType, int $phpType): array
    {
        $response = Http::timeout(10)
            ->withHeaders(['Accept' => 'application/dns-json'])
            ->get(self::DOH_URL, [
                'name' => strtolower(rtrim($host, '.')),
                'type' => (string) $dohType,
            ]);

        if (!$response->successful()) {
            return [];
        }

        $data = $response->json();

        if (!is_array($data) || (int) ($data['Status'] ?? -1) !== 0) {
            return [];
        }

        $answers = $data['Answer'] ?? [];

        if (!is_array($answers)) {
            return [];
        }

        return $this->mapAnswers($answers, $phpType);
    }

    /**
     * @param  list<array<string, mixed>>  $answers
     * @return list<array<string, mixed>>
     */
    private function mapAnswers(array $answers, int $phpType): array
    {
        $records = [];

        foreach ($answers as $answer) {
            if (!is_array($answer)) {
                continue;
            }

            $raw = trim((string) ($answer['data'] ?? ''));

            if ($raw === '') {
                continue;
            }

            if ($phpType === DNS_CNAME) {
                $records[] = ['target' => rtrim($raw, '.')];
                continue;
            }

            if ($phpType === DNS_TXT) {
                $txt = $this->parseTxtData($raw);

                if ($txt === '') {
                    continue;
                }

                $records[] = [
                    'txt' => $txt,
                    'entries' => [$txt],
                ];
            }
        }

        return $records;
    }

    private function parseTxtData(string $data): string
    {
        if (preg_match_all('/"((?:[^"\\\\]|\\\\.)*)"/', $data, $matches)) {
            return implode('', $matches[1]);
        }

        return trim($data, '"');
    }
}
