<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Str;

class ReferralAttributionService
{
    public function resolveSalesPersonId(?string $referralCode): ?int
    {
        $code = $this->normalizeCode($referralCode);
        if ($code === null) {
            return null;
        }

        $sales = User::query()
            ->where('is_sales', true)
            ->where('referral_code', $code)
            ->first();

        return $sales?->id;
    }

    public function normalizeCode(?string $referralCode): ?string
    {
        if ($referralCode === null) {
            return null;
        }

        $code = Str::lower(trim($referralCode));

        return $code !== '' ? $code : null;
    }

    /**
     * Generate a unique referral code from a display name.
     */
    public function generateReferralCode(string $name, ?int $excludeUserId = null): string
    {
        $base = Str::slug($name, '');
        if ($base === '') {
            $base = 'sales';
        }
        $base = Str::lower(Str::limit($base, 40, ''));

        $candidate = $base;
        $suffix = 0;
        while ($this->codeTaken($candidate, $excludeUserId)) {
            $suffix++;
            $candidate = $base.$suffix;
        }

        return $candidate;
    }

    private function codeTaken(string $code, ?int $excludeUserId): bool
    {
        $query = User::query()->where('referral_code', $code);
        if ($excludeUserId !== null) {
            $query->where('id', '!=', $excludeUserId);
        }

        return $query->exists();
    }
}
