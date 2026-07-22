<?php

use App\Models\Workspace;
use App\Support\PagesSubdomain;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        Workspace::query()
            ->whereNull('pages_subdomain')
            ->orderBy('id')
            ->each(function (Workspace $workspace) {
                $workspace->pages_subdomain = PagesSubdomain::allocate(
                    $workspace->slug ?: $workspace->name ?: 'site',
                );
                $workspace->save();
            });
    }

    public function down(): void
    {
        // Keep allocated subdomains.
    }
};
