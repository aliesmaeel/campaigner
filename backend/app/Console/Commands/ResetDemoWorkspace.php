<?php

namespace App\Console\Commands;

use Database\Seeders\DemoWorkspaceSeeder;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('demo:reset')]
#[Description('Reset the public demo workspace to its canonical seeded state')]
class ResetDemoWorkspace extends Command
{
    public function handle(): int
    {
        $this->info('Resetting demo workspace…');
        $this->call('db:seed', ['--class' => DemoWorkspaceSeeder::class, '--force' => true]);
        $this->call('demo:purge-main');
        $this->info('Demo workspace reset complete.');

        return self::SUCCESS;
    }
}
