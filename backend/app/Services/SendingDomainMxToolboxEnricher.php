<?php

namespace App\Services;

use App\Jobs\RefreshMxToolboxForDomain;

class SendingDomainMxToolboxEnricher
{
    public function __construct(private MxToolboxLookupService $mxToolbox) {}

    /**
     * Cache-only enrichment — never calls MXToolbox over HTTP.
     * On cache miss, dispatches a background refresh job.
     *
     * @param  list<string>  $dkimTokens
     * @param  array{dns_records: array<int, array<string, mixed>>, dns_checks: array<string, mixed>}  $dnsResult
     * @return array{dns_records: array<int, array<string, mixed>>, dns_checks: array<string, mixed>, mxtoolbox: array<string, mixed>}
     */
    public function enrich(string $domain, array $dkimTokens, array $dnsResult): array
    {
        $mxtoolbox = $this->mxToolbox->emailAuthChecks($domain, $dkimTokens, useCache: true);

        if (! $mxtoolbox['enabled']) {
            return [
                'dns_records' => $dnsResult['dns_records'],
                'dns_checks' => $dnsResult['dns_checks'],
                'mxtoolbox' => $mxtoolbox,
            ];
        }

        if (! empty($mxtoolbox['pending'])) {
            RefreshMxToolboxForDomain::dispatch($domain, $dkimTokens);
        }

        $dnsChecks = $dnsResult['dns_checks'];
        $dnsRecords = $dnsResult['dns_records'];

        $this->applyDmarcMxResults($dnsChecks, $dnsRecords, $mxtoolbox['dmarc']['issues'] ?? []);
        $this->applySpfMxResults($dnsChecks, $dnsRecords, $domain, $mxtoolbox['spf']['issues'] ?? []);
        $this->applyDkimMxResults($dnsChecks, $dnsRecords, $mxtoolbox['dkim'] ?? []);

        return [
            'dns_records' => $dnsRecords,
            'dns_checks' => $dnsChecks,
            'mxtoolbox' => $mxtoolbox,
        ];
    }

    /**
     * @param  array<string, mixed>  $dnsChecks
     * @param  array<int, array<string, mixed>>  $dnsRecords
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    private function applyDmarcMxResults(array &$dnsChecks, array &$dnsRecords, array $issues): void
    {
        if ($issues === []) {
            return;
        }

        foreach ($dnsRecords as &$record) {
            if (!str_starts_with((string) ($record['name'] ?? ''), '_dmarc.')) {
                continue;
            }

            $record['mxtoolbox_issues'] = $issues;

            if ($this->mxToolbox->hasFailedNamed($issues, 'Multiple Records')) {
                $record['check_status'] = 'problem';
                $record['check_message'] = 'Multiple DMARC records';
            } elseif (($mxtoolboxStatus = $this->mxToolbox->groupStatus($issues)) === 'problem') {
                $record['check_status'] = 'problem';
                $record['check_message'] = $this->firstProblemMessage($issues) ?? 'DMARC validation failed';
            }
        }
        unset($record);

        if ($this->mxToolbox->hasFailedNamed($issues, 'Multiple Records')) {
            $dnsChecks['dmarc'] = ['status' => 'problem', 'label' => 'Multiple records'];
        } elseif ($this->mxToolbox->groupStatus($issues) === 'problem') {
            $dnsChecks['dmarc'] = [
                'status' => 'problem',
                'label' => $this->firstProblemLabel($issues) ?? 'Problem',
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $dnsChecks
     * @param  array<int, array<string, mixed>>  $dnsRecords
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    private function applySpfMxResults(array &$dnsChecks, array &$dnsRecords, string $domain, array $issues): void
    {
        if ($issues === []) {
            return;
        }

        foreach ($dnsRecords as &$record) {
            if (($record['name'] ?? '') !== $domain || ($record['type'] ?? '') !== 'TXT') {
                continue;
            }

            if (!str_contains((string) ($record['purpose'] ?? ''), 'SPF')) {
                continue;
            }

            $record['mxtoolbox_issues'] = $issues;

            if ($this->mxToolbox->groupStatus($issues) === 'problem') {
                $record['check_status'] = 'problem';
                $record['check_message'] = $this->firstProblemMessage($issues) ?? 'SPF validation failed';
            }
        }
        unset($record);

        if ($this->mxToolbox->groupStatus($issues) === 'problem') {
            $dnsChecks['spf'] = [
                'status' => 'problem',
                'label' => $this->firstProblemLabel($issues) ?? 'Problem',
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $dnsChecks
     * @param  array<int, array<string, mixed>>  $dnsRecords
     * @param  list<array{selector: string, issues: list<array>, status: string}>  $dkimResults
     */
    private function applyDkimMxResults(array &$dnsChecks, array &$dnsRecords, array $dkimResults): void
    {
        if ($dkimResults === []) {
            return;
        }

        $verified = 0;
        $total = 0;
        $problemCount = 0;

        foreach ($dkimResults as $entry) {
            $selector = (string) ($entry['selector'] ?? '');
            $issues = $entry['issues'] ?? [];
            $status = (string) ($entry['status'] ?? 'unknown');

            if ($selector === '') {
                continue;
            }

            foreach ($dnsRecords as &$record) {
                $name = (string) ($record['name'] ?? '');
                if (!str_contains($name, '._domainkey.') || !str_starts_with($name, $selector . '.')) {
                    continue;
                }

                $record['mxtoolbox_issues'] = $issues;

                if ($status === 'problem') {
                    $record['check_status'] = 'problem';
                    $record['check_message'] = $this->firstProblemMessage($issues) ?? 'DKIM validation failed';
                }
            }
            unset($record);
        }

        foreach ($dnsRecords as $record) {
            if (!str_contains((string) ($record['purpose'] ?? ''), 'DKIM signing')) {
                continue;
            }

            $total++;
            $checkStatus = (string) ($record['check_status'] ?? '');

            if ($checkStatus === 'verified') {
                $verified++;
            } elseif ($checkStatus === 'problem') {
                $problemCount++;
            }
        }

        if ($problemCount > 0 && isset($dnsChecks['dkim']) && is_array($dnsChecks['dkim'])) {
            $missing = max(0, $total - $verified);
            $dnsChecks['dkim'] = [
                'verified' => $verified,
                'total' => $total,
                'missing' => $missing,
                'status' => 'problem',
                'label' => "{$verified}/{$total} OK ({$problemCount} problem" . ($problemCount === 1 ? '' : 's') . ')',
            ];
        }
    }

    /**
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    private function firstProblemMessage(array $issues): ?string
    {
        foreach ($issues as $issue) {
            if (($issue['level'] ?? '') === 'problem') {
                $info = trim((string) ($issue['info'] ?? ''));

                return $info !== '' ? $info : (string) ($issue['name'] ?? null);
            }
        }

        return null;
    }

    /**
     * @param  list<array{level: string, name: string, info: string, url: string}>  $issues
     */
    private function firstProblemLabel(array $issues): ?string
    {
        foreach ($issues as $issue) {
            if (($issue['level'] ?? '') === 'problem') {
                return (string) ($issue['name'] ?? null);
            }
        }

        return null;
    }
}
