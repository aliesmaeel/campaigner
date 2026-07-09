<?php

namespace Tests\Unit;

use App\Services\PhpDnsResolver;
use App\Services\PublicDnsResolver;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PublicDnsResolverTest extends TestCase
{
    public function test_txt_lookup_uses_cloudflare_doh(): void
    {
        Http::fake([
            'cloudflare-dns.com/dns-query*' => Http::response([
                'Status' => 0,
                'Answer' => [
                    [
                        'name' => 'example.com',
                        'type' => 16,
                        'TTL' => 300,
                        'data' => '"v=spf1 include:amazonses.com ~all"',
                    ],
                ],
            ]),
        ]);

        $resolver = new PublicDnsResolver(new PhpDnsResolver());
        $records = $resolver->lookup('example.com', DNS_TXT);

        $this->assertCount(1, $records);
        $this->assertSame('v=spf1 include:amazonses.com ~all', $records[0]['txt']);
    }

    public function test_cname_lookup_uses_cloudflare_doh(): void
    {
        Http::fake([
            'cloudflare-dns.com/dns-query*' => Http::response([
                'Status' => 0,
                'Answer' => [
                    [
                        'name' => 'token._domainkey.example.com',
                        'type' => 5,
                        'TTL' => 300,
                        'data' => 'token.dkim.amazonses.com.',
                    ],
                ],
            ]),
        ]);

        $resolver = new PublicDnsResolver(new PhpDnsResolver());
        $records = $resolver->lookup('token._domainkey.example.com', DNS_CNAME);

        $this->assertCount(1, $records);
        $this->assertSame('token.dkim.amazonses.com', $records[0]['target']);
    }

    public function test_falls_back_to_system_resolver_when_doh_fails(): void
    {
        Http::fake([
            'cloudflare-dns.com/dns-query*' => Http::response('error', 500),
        ]);

        $fallback = new class extends PhpDnsResolver
        {
            public function lookup(string $host, int $type): array
            {
                return [['txt' => 'fallback-value', 'entries' => ['fallback-value']]];
            }
        };

        $resolver = new PublicDnsResolver($fallback);
        $records = $resolver->lookup('example.com', DNS_TXT);

        $this->assertSame('fallback-value', $records[0]['txt']);
    }
}
