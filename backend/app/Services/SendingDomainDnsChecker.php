<?php

namespace App\Services;

use App\Contracts\DnsResolver;
use Illuminate\Support\Facades\Cache;

class SendingDomainDnsChecker
{
    public function __construct(private DnsResolver $resolver) {}

    /**
     * @param  array<int, array<string, string>>  $records
     * @return array{dns_records: array<int, array<string, string>>, dns_checks: array<string, mixed>}
     */
    public function check(string $domain, array $records): array
    {
        return Cache::remember(
            'sending-domain-dns-check:' . strtolower($domain),
            60,
            fn () => $this->checkUncached($domain, $records),
        );
    }

    /**
     * @param  array<int, array<string, string>>  $records
     * @return array{dns_records: array<int, array<string, string>>, dns_checks: array<string, mixed>}
     */
    public function checkUncached(string $domain, array $records): array
    {
        $domain = strtolower(rtrim($domain, '.'));

        $dkimVerified = 0;
        $dkimTotal = 0;
        $domainOwnershipStatus = 'missing';

        $checkedRecords = [];

        foreach ($records as $record) {
            $purpose = $record['purpose'] ?? '';
            $check = $this->checkRecord($domain, $record);

            if (str_contains($purpose, 'Domain ownership')) {
                $domainOwnershipStatus = $check['check_status'] === 'verified' ? 'verified' : $check['check_status'];
            }

            if (str_contains($purpose, 'DKIM signing')) {
                $dkimTotal++;
                if ($check['check_status'] === 'verified') {
                    $dkimVerified++;
                }
            }

            $checkedRecords[] = array_merge($record, $check);
        }

        $spfStatus = $this->checkSpf($domain);
        $dmarcStatus = $this->checkDmarc($domain);

        return [
            'dns_records' => $checkedRecords,
            'dns_checks' => [
                'domain_ownership' => $this->summaryEntry($domainOwnershipStatus),
                'dkim' => $this->dkimSummary($dkimVerified, $dkimTotal),
                'spf' => $this->summaryEntry($spfStatus['check_status']),
                'dmarc' => $this->dmarcSummaryEntry($dmarcStatus['check_status']),
            ],
        ];
    }

    /**
     * @param  array<string, string>  $record
     * @return array{check_status: string, check_message: string}
     */
    private function checkRecord(string $domain, array $record): array
    {
        $type = strtoupper($record['type'] ?? '');
        $name = $this->normalizeHost($record['name'] ?? '');
        $expected = $this->normalizeTxt($record['value'] ?? '');

        if ($name === '' || $expected === '') {
            return ['check_status' => 'unknown', 'check_message' => 'DNS lookup failed'];
        }

        try {
            if ($type === 'TXT' && str_starts_with($name, '_amazonses.')) {
                return $this->checkTxtMatch($name, $expected);
            }

            if ($type === 'CNAME' && str_contains($name, '._domainkey.')) {
                return $this->checkCnameMatch($name, $expected);
            }

            if ($type === 'TXT' && $name === $domain) {
                return $this->checkSpfRecord($name);
            }

            if ($type === 'TXT' && str_starts_with($name, '_dmarc.')) {
                return $this->checkDmarcRecord($name);
            }
        } catch (\Throwable) {
            return ['check_status' => 'unknown', 'check_message' => 'DNS lookup failed'];
        }

        return ['check_status' => 'unknown', 'check_message' => 'DNS lookup failed'];
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkTxtMatch(string $host, string $expected): array
    {
        $txts = $this->txtValues($host);

        if ($txts === []) {
            return ['check_status' => 'missing', 'check_message' => 'Not found in DNS'];
        }

        foreach ($txts as $txt) {
            if ($txt === $expected) {
                return ['check_status' => 'verified', 'check_message' => 'Found'];
            }
        }

        return ['check_status' => 'mismatch', 'check_message' => 'Wrong value'];
    }

    /**
     * Public CNAME check (used by custom pages-domain verification).
     *
     * @return array{check_status: string, check_message: string}
     */
    public function verifyCname(string $host, string $expectedTarget): array
    {
        return $this->checkCnameMatch($host, $expectedTarget);
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkCnameMatch(string $host, string $expected): array
    {
        $records = $this->resolver->lookup($host, DNS_CNAME);

        if ($records === []) {
            return ['check_status' => 'missing', 'check_message' => 'Not found in DNS'];
        }

        $expectedNorm = $this->normalizeHost($expected);

        foreach ($records as $record) {
            $target = $this->normalizeHost((string) ($record['target'] ?? ''));

            if ($target === $expectedNorm || str_ends_with($target, $expectedNorm)) {
                return ['check_status' => 'verified', 'check_message' => 'Found'];
            }
        }

        return ['check_status' => 'mismatch', 'check_message' => 'Wrong value'];
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkSpf(string $domain): array
    {
        try {
            return $this->checkSpfRecord($domain);
        } catch (\Throwable) {
            return ['check_status' => 'unknown', 'check_message' => 'DNS lookup failed'];
        }
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkSpfRecord(string $host): array
    {
        $txts = $this->txtValues($host);

        if ($txts === []) {
            return ['check_status' => 'missing', 'check_message' => 'Not found in DNS'];
        }

        foreach ($txts as $txt) {
            if (str_contains(strtolower($txt), 'v=spf1') && str_contains(strtolower($txt), 'include:amazonses.com')) {
                return ['check_status' => 'verified', 'check_message' => 'Found'];
            }
        }

        foreach ($txts as $txt) {
            if (str_contains(strtolower($txt), 'v=spf1')) {
                return [
                    'check_status' => 'mismatch',
                    'check_message' => 'Found SPF but missing include:amazonses.com: ' . $txt,
                ];
            }
        }

        return ['check_status' => 'missing', 'check_message' => 'Not found in DNS'];
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkDmarc(string $domain): array
    {
        try {
            return $this->checkDmarcRecord('_dmarc.' . $domain);
        } catch (\Throwable) {
            return ['check_status' => 'unknown', 'check_message' => 'DNS lookup failed'];
        }
    }

    /**
     * @return array{check_status: string, check_message: string}
     */
    private function checkDmarcRecord(string $host): array
    {
        $txts = $this->txtValues($host);

        if ($txts === []) {
            return ['check_status' => 'missing', 'check_message' => 'Not found in DNS'];
        }

        $dmarcRecords = [];
        foreach ($txts as $txt) {
            if (str_starts_with(strtoupper($txt), 'V=DMARC1')) {
                $dmarcRecords[] = $txt;
            }
        }

        if (count($dmarcRecords) > 1) {
            return ['check_status' => 'problem', 'check_message' => 'Multiple DMARC records'];
        }

        if ($dmarcRecords !== []) {
            return ['check_status' => 'verified', 'check_message' => 'Found'];
        }

        return ['check_status' => 'mismatch', 'check_message' => 'Wrong value'];
    }

    /**
     * @return list<string>
     */
    private function txtValues(string $host): array
    {
        $records = $this->resolver->lookup($host, DNS_TXT);
        $values = [];

        foreach ($records as $record) {
            if (!empty($record['entries']) && is_array($record['entries'])) {
                $values[] = $this->normalizeTxt(implode('', $record['entries']));
            } elseif (isset($record['txt'])) {
                $values[] = $this->normalizeTxt((string) $record['txt']);
            }
        }

        return $values;
    }

    private function normalizeHost(string $value): string
    {
        return strtolower(rtrim(trim($value), '.'));
    }

    private function normalizeTxt(string $value): string
    {
        $value = trim($value);
        $value = trim($value, '"');

        return strtolower(rtrim($value, '.'));
    }

    /**
     * @return array{status: string, label: string}
     */
    private function summaryEntry(string $checkStatus): array
    {
        return match ($checkStatus) {
            'verified' => ['status' => 'verified', 'label' => 'OK'],
            'problem' => ['status' => 'problem', 'label' => 'Problem'],
            'mismatch' => ['status' => 'mismatch', 'label' => 'Mismatch'],
            'unknown' => ['status' => 'unknown', 'label' => 'Unknown'],
            default => ['status' => 'missing', 'label' => 'Missing'],
        };
    }

    private function dmarcSummaryEntry(string $checkStatus): array
    {
        if ($checkStatus === 'problem') {
            return ['status' => 'problem', 'label' => 'Multiple records'];
        }

        return $this->summaryEntry($checkStatus);
    }

    /**
     * @return array{verified: int, total: int, missing: int, status: string, label: string}
     */
    private function dkimSummary(int $verified, int $total): array
    {
        $missing = max(0, $total - $verified);

        if ($total === 0) {
            return [
                'verified' => 0,
                'total' => 0,
                'missing' => 0,
                'status' => 'missing',
                'label' => 'Missing',
            ];
        }

        if ($verified === $total) {
            return [
                'verified' => $verified,
                'total' => $total,
                'missing' => 0,
                'status' => 'verified',
                'label' => "{$verified}/{$total} OK",
            ];
        }

        return [
            'verified' => $verified,
            'total' => $total,
            'missing' => $missing,
            'status' => $verified > 0 ? 'partial' : 'missing',
            'label' => "{$verified}/{$total} OK ({$missing} missing)",
        ];
    }
}
