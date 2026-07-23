<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Resolve duplicate ses_domain claims before adding a unique index.
        // Keep the verified user when possible; otherwise the lowest id.
        $duplicates = DB::table('users')
            ->selectRaw('LOWER(ses_domain) as domain_key')
            ->whereNotNull('ses_domain')
            ->where('ses_domain', '!=', '')
            ->groupByRaw('LOWER(ses_domain)')
            ->havingRaw('COUNT(*) > 1')
            ->pluck('domain_key');

        foreach ($duplicates as $domainKey) {
            $users = DB::table('users')
                ->whereRaw('LOWER(ses_domain) = ?', [$domainKey])
                ->orderByDesc('ses_verified')
                ->orderBy('id')
                ->get(['id', 'ses_domain', 'ses_verified']);

            $keeperId = $users->first()?->id;
            if (! $keeperId) {
                continue;
            }

            DB::table('users')
                ->whereIn('id', $users->pluck('id')->filter(fn ($id) => $id !== $keeperId))
                ->update([
                    'ses_domain'   => null,
                    'ses_verified' => false,
                ]);
        }

        // Normalize casing for consistent uniqueness.
        DB::table('users')
            ->whereNotNull('ses_domain')
            ->where('ses_domain', '!=', '')
            ->orderBy('id')
            ->chunkById(200, function ($rows) {
                foreach ($rows as $row) {
                    $normalized = strtolower(rtrim(trim($row->ses_domain), '.'));
                    if ($normalized !== $row->ses_domain) {
                        DB::table('users')->where('id', $row->id)->update([
                            'ses_domain' => $normalized,
                        ]);
                    }
                }
            });

        Schema::table('users', function (Blueprint $table) {
            $table->unique('ses_domain');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['ses_domain']);
        });
    }
};
