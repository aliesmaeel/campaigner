<?php

namespace App\Console\Commands\Admin;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('admin:promote {email} {--demote : Revoke super-admin instead of granting}')]
#[Description('Promote a user to super admin (or demote with --demote)')]
class PromoteUser extends Command
{
    public function handle(): int
    {
        $email = $this->argument('email');
        $user = User::where('email', $email)->first();

        if (!$user) {
            $this->error("No user found with email: {$email}");
            return self::FAILURE;
        }

        $demote = (bool) $this->option('demote');
        $user->is_super_admin = !$demote;
        $user->save();

        $this->info($demote
            ? "Revoked super-admin from {$user->email}"
            : "Granted super-admin to {$user->email}");

        return self::SUCCESS;
    }
}
