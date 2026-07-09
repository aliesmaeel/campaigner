<?php

namespace App\Contracts;

interface DnsResolver
{
    /**
     * @return list<array<string, mixed>>
     */
    public function lookup(string $host, int $type): array;
}
