<?php

namespace App\Support;

class SimulatorEmailBuilder
{
    /**
     * Build plus-addressed simulator emails: {local}+{keyword}{n}@{domain}
     *
     * @return array<int, string>
     */
    public static function build(string $baseEmail, string $keyword, int $start, int $count): array
    {
        $baseEmail = strtolower(trim($baseEmail));
        $keyword = trim($keyword);

        if (!str_contains($baseEmail, '@')) {
            throw new \InvalidArgumentException('Invalid base email address.');
        }

        [$local, $domain] = explode('@', $baseEmail, 2);

        $emails = [];
        for ($i = 0; $i < $count; $i++) {
            $emails[] = $local . '+' . $keyword . ($start + $i) . '@' . $domain;
        }

        return $emails;
    }
}
