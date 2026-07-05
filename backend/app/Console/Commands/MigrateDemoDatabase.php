<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;

#[Signature('demo:migrate {--force : Force the operation to run in production}')]
#[Description('Run migrations against the isolated demo database')]
class MigrateDemoDatabase extends Command
{
    public function handle(): int
    {
        $this->info('Migrating demo database…');

        Artisan::call('migrate', [
            '--database' => config('database.demo', 'demo'),
            '--force' => (bool) $this->option('force'),
        ]);

        $this->output->write(Artisan::output());
        $this->info('Demo database migrations complete.');

        return self::SUCCESS;
    }
}
