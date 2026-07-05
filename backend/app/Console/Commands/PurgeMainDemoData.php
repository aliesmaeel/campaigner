<?php

namespace App\Console\Commands;

use App\Models\Workspace;
use App\Support\Demo;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

#[Signature('demo:purge-main')]
#[Description('Remove legacy demo workspace data from the main database')]
class PurgeMainDemoData extends Command
{
    public function handle(): int
    {
        $slug = Demo::workspaceSlug();
        $workspace = Workspace::where('slug', $slug)->first();

        if (!$workspace) {
            $this->info('No demo workspace found in main database.');

            return self::SUCCESS;
        }

        $this->warn("Purging demo workspace #{$workspace->id} ({$slug}) from main database…");

        DB::transaction(function () use ($workspace) {
            $workspace->delete();
        });

        $this->info('Main database demo workspace removed. Auth user for demo remains on main DB.');

        return self::SUCCESS;
    }
}
