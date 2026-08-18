<?php

namespace App\Support;

use App\Mail\AsyncOutcomeMail;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

/**
 * Minimal email notices for long-running jobs (import / blast / workflow limits).
 *
 * SES sandbox/local requires a verified From. Prefer the account's verified
 * sending domain over MAIL_FROM_ADDRESS (often an unverified product address).
 */
class AsyncOutcomeNotifier
{
    public static function notifyWorkspaceOwner(
        Workspace $workspace,
        string $subject,
        string $bodyHtml,
        ?string $actionLabel = null,
        ?string $actionUrl = null,
    ): void {
        $owner = $workspace->owner;
        if (! $owner?->email) {
            return;
        }

        static::notifyUser($owner, $subject, $bodyHtml, $actionLabel, $actionUrl);
    }

    public static function notifyUser(
        User $user,
        string $subject,
        string $bodyHtml,
        ?string $actionLabel = null,
        ?string $actionUrl = null,
    ): void {
        if (! $user->email) {
            return;
        }

        [$fromEmail, $fromName] = static::resolveFrom($user);
        if (! $fromEmail) {
            Log::warning('Async outcome email skipped: no verified From address', [
                'user_id' => $user->id,
                'subject' => $subject,
            ]);

            return;
        }

        try {
            Mail::to($user->email)->send(new AsyncOutcomeMail(
                subjectLine: $subject,
                greetingName: (string) ($user->name ?: 'there'),
                bodyHtml: $bodyHtml,
                actionLabel: $actionLabel,
                actionUrl: $actionUrl,
                fromEmail: $fromEmail,
                fromName: $fromName,
                configurationSet: $user->ses_configuration_set,
            ));
        } catch (\Throwable $e) {
            Log::warning('Async outcome email failed', [
                'user_id' => $user->id,
                'subject' => $subject,
                'from' => $fromEmail,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * @return array{0: ?string, 1: string}
     */
    public static function resolveFrom(User $user): array
    {
        $name = (string) ($user->ses_sender_name ?: config('mail.from.name', 'SwiftCampaign'));

        if ($user->ses_sender_email) {
            return [$user->ses_sender_email, $name];
        }

        $domain = WorkspaceSending::normalizeDomain((string) ($user->ses_domain ?? ''));
        if ($domain !== '' && $user->ses_verified) {
            return ["noreply@{$domain}", $name];
        }

        // Non-SES mailers (log/smtp) can still use the app default.
        if (config('mail.default') !== 'ses') {
            return [(string) config('mail.from.address'), $name];
        }

        return [null, $name];
    }

    public static function appUrl(string $path = ''): string
    {
        $base = rtrim((string) config('services.frontend.url', config('app.url')), '/');

        return $base . '/' . ltrim($path, '/');
    }
}
