<?php

namespace Tests\Unit;

use App\Contracts\DnsResolver;
use App\Services\SendingDomainDnsChecker;
use PHPUnit\Framework\TestCase;

class SendingDomainDnsCheckerTest extends TestCase
{
    private FakeDnsResolver $resolver;

    private SendingDomainDnsChecker $checker;

    protected function setUp(): void
    {
        parent::setUp();
        $this->resolver = new FakeDnsResolver();
        $this->checker = new SendingDomainDnsChecker($this->resolver);
    }

    public function test_domain_ownership_verified_when_token_matches(): void
    {
        $domain = 'example.com';
        $token = 'abc123token';

        $this->resolver->setTxt('_amazonses.example.com', [$token]);

        $records = [
            [
                'type' => 'TXT',
                'name' => '_amazonses.example.com',
                'value' => $token,
                'purpose' => 'Domain ownership (required)',
            ],
        ];

        $result = $this->checker->checkUncached($domain, $records);

        $this->assertSame('verified', $result['dns_records'][0]['check_status']);
        $this->assertSame('OK', $result['dns_checks']['domain_ownership']['label']);
    }

    public function test_domain_ownership_mismatch_when_wrong_token(): void
    {
        $this->resolver->setTxt('_amazonses.example.com', ['wrong-token']);

        $records = [
            [
                'type' => 'TXT',
                'name' => '_amazonses.example.com',
                'value' => 'expected-token',
                'purpose' => 'Domain ownership (required)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('mismatch', $result['dns_records'][0]['check_status']);
        $this->assertSame('Mismatch', $result['dns_checks']['domain_ownership']['label']);
    }

    public function test_dkim_cname_verified_with_trailing_dot_and_case(): void
    {
        $this->resolver->setCname(
            'token1._domainkey.example.com',
            'TOKEN1.DKIM.AMAZONSES.COM.',
        );

        $records = [
            [
                'type' => 'CNAME',
                'name' => 'token1._domainkey.example.com',
                'value' => 'token1.dkim.amazonses.com',
                'purpose' => 'DKIM signing (required)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('verified', $result['dns_records'][0]['check_status']);
        $this->assertSame('1/1 OK', $result['dns_checks']['dkim']['label']);
    }

    public function test_dkim_partial_summary(): void
    {
        $this->resolver->setCname(
            'token1._domainkey.example.com',
            'token1.dkim.amazonses.com',
        );

        $records = [
            [
                'type' => 'CNAME',
                'name' => 'token1._domainkey.example.com',
                'value' => 'token1.dkim.amazonses.com',
                'purpose' => 'DKIM signing (required)',
            ],
            [
                'type' => 'CNAME',
                'name' => 'token2._domainkey.example.com',
                'value' => 'token2.dkim.amazonses.com',
                'purpose' => 'DKIM signing (required)',
            ],
            [
                'type' => 'CNAME',
                'name' => 'token3._domainkey.example.com',
                'value' => 'token3.dkim.amazonses.com',
                'purpose' => 'DKIM signing (required)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame(1, $result['dns_checks']['dkim']['verified']);
        $this->assertSame(3, $result['dns_checks']['dkim']['total']);
        $this->assertSame('1/3 OK (2 missing)', $result['dns_checks']['dkim']['label']);
    }

    public function test_spf_passes_when_amazonses_merged_into_existing_record(): void
    {
        $this->resolver->setTxt(
            'example.com',
            ['v=spf1 include:_spf.google.com include:amazonses.com ~all'],
        );

        $records = [
            [
                'type' => 'TXT',
                'name' => 'example.com',
                'value' => 'v=spf1 include:amazonses.com ~all',
                'purpose' => 'SPF (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('verified', $result['dns_checks']['spf']['status']);
        $this->assertSame('OK', $result['dns_checks']['spf']['label']);
    }

    public function test_spf_fails_when_no_amazonses_include(): void
    {
        $this->resolver->setTxt('example.com', ['v=spf1 include:_spf.google.com ~all']);

        $records = [
            [
                'type' => 'TXT',
                'name' => 'example.com',
                'value' => 'v=spf1 include:amazonses.com ~all',
                'purpose' => 'SPF (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('mismatch', $result['dns_checks']['spf']['status']);
        $this->assertSame('Mismatch', $result['dns_checks']['spf']['label']);
        $this->assertStringContainsString('include:amazonses.com', $result['dns_records'][0]['check_message']);
    }

    public function test_spf_verified_when_txt_entries_are_split(): void
    {
        $this->resolver->setTxtEntries('example.com', ['v=spf1 include:', 'amazonses.com ~all']);

        $records = [
            [
                'type' => 'TXT',
                'name' => 'example.com',
                'value' => 'v=spf1 include:amazonses.com ~all',
                'purpose' => 'SPF (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('verified', $result['dns_checks']['spf']['status']);
    }

    public function test_dmarc_passes_when_record_present(): void
    {
        $this->resolver->setTxt(
            '_dmarc.example.com',
            ['v=DMARC1; p=none; rua=mailto:dmarc@example.com'],
        );

        $records = [
            [
                'type' => 'TXT',
                'name' => '_dmarc.example.com',
                'value' => 'v=DMARC1; p=none; rua=mailto:dmarc-reports@example.com',
                'purpose' => 'DMARC (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('verified', $result['dns_checks']['dmarc']['status']);
        $this->assertSame('OK', $result['dns_checks']['dmarc']['label']);
    }

    public function test_dmarc_missing_when_not_found(): void
    {
        $records = [
            [
                'type' => 'TXT',
                'name' => '_dmarc.example.com',
                'value' => 'v=DMARC1; p=none; rua=mailto:dmarc-reports@example.com',
                'purpose' => 'DMARC (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('missing', $result['dns_checks']['dmarc']['status']);
        $this->assertSame('Missing', $result['dns_checks']['dmarc']['label']);
    }

    public function test_dmarc_problem_when_multiple_records(): void
    {
        $this->resolver->setTxt('_dmarc.example.com', [
            'v=DMARC1; p=none; rua=mailto:dmarc@example.com',
            'v=DMARC1; p=quarantine; rua=mailto:reports@example.com',
        ]);

        $records = [
            [
                'type' => 'TXT',
                'name' => '_dmarc.example.com',
                'value' => 'v=DMARC1; p=none; rua=mailto:dmarc-reports@example.com',
                'purpose' => 'DMARC (recommended)',
            ],
        ];

        $result = $this->checker->checkUncached('example.com', $records);

        $this->assertSame('problem', $result['dns_records'][0]['check_status']);
        $this->assertSame('Multiple DMARC records', $result['dns_records'][0]['check_message']);
        $this->assertSame('problem', $result['dns_checks']['dmarc']['status']);
        $this->assertSame('Multiple records', $result['dns_checks']['dmarc']['label']);
    }
}

class FakeDnsResolver implements DnsResolver
{
    /** @var array<string, list<string>> */
    private array $txt = [];

    /** @var array<string, list<string>> */
    private array $txtEntries = [];

    /** @var array<string, string> */
    private array $cname = [];

    /**
     * @param  list<string>  $values
     */
    public function setTxt(string $host, array $values): void
    {
        $this->txt[strtolower(rtrim($host, '.'))] = $values;
    }

    /**
     * @param  list<string>  $entries
     */
    public function setTxtEntries(string $host, array $entries): void
    {
        $host = strtolower(rtrim($host, '.'));
        $this->txt[$host] = [implode('', $entries)];
        $this->txtEntries[$host] = $entries;
    }

    public function setCname(string $host, string $target): void
    {
        $this->cname[strtolower(rtrim($host, '.'))] = $target;
    }

    public function lookup(string $host, int $type): array
    {
        $host = strtolower(rtrim($host, '.'));

        if ($type === DNS_TXT) {
            $hostKey = $host;
            $entries = $this->txtEntries[$hostKey] ?? null;

            if ($entries !== null) {
                return [
                    [
                        'txt' => implode('', $entries),
                        'entries' => $entries,
                    ],
                ];
            }

            $values = $this->txt[$hostKey] ?? [];

            return array_map(fn (string $txt) => ['txt' => $txt, 'entries' => [$txt]], $values);
        }

        if ($type === DNS_CNAME) {
            if (!isset($this->cname[$host])) {
                return [];
            }

            return [['target' => $this->cname[$host]]];
        }

        return [];
    }
}
