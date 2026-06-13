<?php

namespace App\Console\Commands;

use App\Models\Workspace;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

#[Signature('test:generate-contacts {count=1000} {workspace-id=1} {--email= : Gmail address for plus-alias delivery}')]
#[Description('Generate test contacts with Gmail aliases for load testing')]
class GenerateTestContacts extends Command
{
    public function handle(): int
    {
        $count = max(1, (int) $this->argument('count'));
        $workspaceId = (int) $this->argument('workspace-id');
        $baseEmail = $this->option('email');

        if (!$baseEmail || !str_contains($baseEmail, '@')) {
            $this->error('Provide a valid Gmail address with --email=you@gmail.com');

            return self::FAILURE;
        }

        if (!Workspace::whereKey($workspaceId)->exists()) {
            $this->error("Workspace {$workspaceId} does not exist.");

            return self::FAILURE;
        }

        [$username, $domain] = explode('@', $baseEmail, 2);
        $now = now();
        $randomName = $this->randomNameGenerator();

        $this->info("Generating {$count} test contacts...");
        $this->info("Base email: {$baseEmail}");
        $this->info("Workspace ID: {$workspaceId}");
        $this->newLine();

        $bar = $this->output->createProgressBar($count);
        $bar->start();

        $contacts = [];
        for ($i = 1; $i <= $count; $i++) {
            ['first_name' => $firstName, 'last_name' => $lastName] = $randomName();

            $contacts[] = [
                'workspace_id' => $workspaceId,
                'email' => "{$username}+loadtest{$i}@{$domain}",
                'first_name' => $firstName,
                'last_name' => $lastName,
                'is_active' => true,
                'subscribed_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if ($i % 100 === 0) {
                DB::table('contacts')->insert($contacts);
                $contacts = [];
            }

            $bar->advance();
        }

        if ($contacts !== []) {
            DB::table('contacts')->insert($contacts);
        }

        $bar->finish();
        $this->newLine(2);

        $this->info("Successfully created {$count} test contacts.");
        $this->newLine();
        $this->table(
            ['Detail', 'Value'],
            [
                ['Total Created', $count],
                ['Workspace ID', $workspaceId],
                ['Email Range', "{$username}+loadtest1@{$domain} to {$username}+loadtest{$count}@{$domain}"],
                ['All Go To', $baseEmail],
                ['Table', 'contacts'],
            ]
        );

        $this->newLine();
        $this->info('Next steps:');
        $this->line('  1. Launch your campaign to these contacts');
        $this->line('  2. php artisan horizon');
        $this->line('  3. Monitor sends and check ' . $baseEmail);

        return self::SUCCESS;
    }

    /**
     * @return \Closure(): array{first_name: string, last_name: string}
     */
    private function randomNameGenerator(): \Closure
    {
        if (class_exists(\Faker\Factory::class)) {
            $faker = \Faker\Factory::create();

            return fn (): array => [
                'first_name' => $faker->firstName(),
                'last_name' => $faker->lastName(),
            ];
        }

        $firstNames = [
            'James', 'Mary', 'Robert', 'Patricia', 'John', 'Jennifer', 'Michael', 'Linda',
            'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica',
            'Thomas', 'Sarah', 'Charles', 'Karen', 'Christopher', 'Lisa', 'Daniel', 'Nancy',
        ];
        $lastNames = [
            'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
            'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson',
            'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White',
        ];

        return fn (): array => [
            'first_name' => $firstNames[array_rand($firstNames)],
            'last_name' => $lastNames[array_rand($lastNames)],
        ];
    }
}
