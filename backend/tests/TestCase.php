<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Artisan;
use Laravel\Passport\Passport;
use Tests\Concerns\InteractsWithWorkspaces;

abstract class TestCase extends BaseTestCase
{
    use InteractsWithWorkspaces;

    protected function setUp(): void
    {
        parent::setUp();

        $this->ensurePassportKeys();
    }

    /**
     * The MCP server's OAuth guard needs Passport's RSA keys, which live in
     * storage/ and are gitignored. Generate them once on a fresh checkout so
     * `php artisan test` works in CI without a manual `passport:keys` step.
     */
    private function ensurePassportKeys(): void
    {
        if (file_exists(Passport::keyPath('oauth-private.key')) && file_exists(Passport::keyPath('oauth-public.key'))) {
            return;
        }

        Artisan::call('passport:keys', ['--no-interaction' => true]);
    }
}
