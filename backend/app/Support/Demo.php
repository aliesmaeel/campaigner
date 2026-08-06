<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use App\Support\DemoContext;

class Demo
{
    public static function enabled(): bool
    {
        return (bool) config('services.demo.enabled', true);
    }

    public static function userEmail(): string
    {
        return (string) config('services.demo.user_email', 'demo@swiftcampaign.net');
    }

    public static function workspaceSlug(): string
    {
        return (string) config('services.demo.workspace_slug', 'demo');
    }

    public static function connectionName(): string
    {
        return (string) config('database.demo', 'demo');
    }

    public static function isDemoUser(?User $user): bool
    {
        if (!$user) {
            return false;
        }

        return strtolower($user->email) === strtolower(self::userEmail());
    }

    public static function isDemoWorkspace(?Workspace $workspace): bool
    {
        if ($workspace === null || ! self::enabled()) {
            return false;
        }

        $demo = self::demoWorkspace();
        if (!$demo) {
            return false;
        }

        return (int) $workspace->id === (int) $demo->id
            && $workspace->slug === self::workspaceSlug();
    }

    public static function activateContextIfDemoUser(?User $user): bool
    {
        if (!$user || !self::isDemoUser($user)) {
            return false;
        }

        app(DemoContext::class)->activate();

        return true;
    }

    public static function resolveDemoUserFromRequest(): ?User
    {
        $user = auth()->user();
        if ($user) {
            return $user;
        }

        $token = request()->bearerToken();
        if (!$token) {
            return null;
        }

        $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($token);

        return $accessToken?->tokenable instanceof User ? $accessToken->tokenable : null;
    }

    public static function demoUser(): ?User
    {
        return User::where('email', self::userEmail())->first();
    }

    public static function demoWorkspace(): ?Workspace
    {
        if (! self::enabled()) {
            return null;
        }

        try {
            return Workspace::on(self::connectionName())
                ->where('slug', self::workspaceSlug())
                ->first();
        } catch (\Throwable) {
            return null;
        }
    }
}
