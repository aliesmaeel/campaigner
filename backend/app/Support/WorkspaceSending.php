<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Http\JsonResponse;

class WorkspaceSending
{
    public static function normalizeDomain(string $domain): string
    {
        $domain = strtolower(trim($domain));
        $domain = rtrim($domain, '.');

        return $domain;
    }

    public static function isValidDomain(string $domain): bool
    {
        return (bool) preg_match(
            '/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/',
            $domain
        );
    }

    public static function emailMatchesDomain(string $email, string $domain): bool
    {
        $email  = strtolower(trim($email));
        $domain = self::normalizeDomain($domain);

        return str_ends_with($email, '@' . $domain);
    }

    /** Workspace campaigns use the account owner's verified sending domain. */
    public static function sendingAccount(Workspace $workspace): ?User
    {
        return $workspace->owner;
    }

    public static function sesNotVerifiedError(Workspace $workspace): JsonResponse
    {
        $owner = self::sendingAccount($workspace);

        return response()->json([
            'message' => 'Verify your sending domain before sending campaigns. Complete Email setup on your account, then check verification status.',
            'ses_not_verified' => true,
            'ses_domain' => $owner?->ses_domain,
            'setup_path' => '/email-setup',
        ], 422);
    }

    public static function fromEmailDomainError(string $fromEmail, string $domain): JsonResponse
    {
        return response()->json([
            'message' => "From email must use your verified sending domain (@{$domain}).",
            'errors' => [
                'from_email' => ["The from address must end with @{$domain}."],
            ],
        ], 422);
    }

    public static function fromEmailError(Workspace $workspace, string $fromEmail): ?JsonResponse
    {
        $owner = self::sendingAccount($workspace);
        $domain = $owner?->ses_domain;
        if (!$domain) {
            return null;
        }

        if (!self::emailMatchesDomain($fromEmail, $domain)) {
            return self::fromEmailDomainError($fromEmail, $domain);
        }

        return null;
    }

    public static function canSendCampaigns(Workspace $workspace): bool
    {
        $owner = self::sendingAccount($workspace);

        return $owner && (bool) $owner->ses_verified;
    }

    /**
     * Another account already claimed this sending domain (pending or verified).
     */
    public static function domainClaimedByAnotherUser(string $domain, ?User $except = null): bool
    {
        $domain = self::normalizeDomain($domain);

        $query = User::query()->whereRaw('LOWER(ses_domain) = ?', [$domain]);

        if ($except?->id) {
            $query->where('id', '!=', $except->id);
        }

        return $query->exists();
    }

    /**
     * @throws \InvalidArgumentException when the domain is claimed by another account
     */
    public static function assertDomainAvailable(string $domain, User $user): void
    {
        $domain = self::normalizeDomain($domain);

        if (self::domainClaimedByAnotherUser($domain, $user)) {
            throw new \InvalidArgumentException(
                'This domain is already connected to another SwiftCampaign account. '
                . 'Use a domain you own, or contact support if you believe this is a mistake.'
            );
        }
    }
}
