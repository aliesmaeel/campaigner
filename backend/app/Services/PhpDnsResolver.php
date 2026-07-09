<?php

namespace App\Services;

use App\Contracts\DnsResolver;

class PhpDnsResolver implements DnsResolver
{
    public function lookup(string $host, int $type): array
    {
        $records = @dns_get_record($host, $type);

        return is_array($records) ? $records : [];
    }
}
