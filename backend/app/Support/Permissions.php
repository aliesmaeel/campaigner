<?php

namespace App\Support;

class Permissions
{
    public const CONTACTS_READ      = 'contacts.read';
    public const CONTACTS_WRITE     = 'contacts.write';
    public const CONTACTS_DELETE    = 'contacts.delete';
    public const CAMPAIGNS_READ     = 'campaigns.read';
    public const CAMPAIGNS_WRITE    = 'campaigns.write';
    public const CAMPAIGNS_SEND     = 'campaigns.send';
    public const TEMPLATES_READ     = 'templates.read';
    public const TEMPLATES_WRITE    = 'templates.write';
    public const TAGS_MANAGE        = 'tags.manage';
    public const IMPORTS_RUN        = 'imports.run';
    public const MEMBERS_MANAGE     = 'members.manage';
    public const SETTINGS_MANAGE    = 'settings.manage';
    public const BILLING_MANAGE     = 'billing.manage';

    public static function all(): array
    {
        return [
            self::CONTACTS_READ,
            self::CONTACTS_WRITE,
            self::CONTACTS_DELETE,
            self::CAMPAIGNS_READ,
            self::CAMPAIGNS_WRITE,
            self::CAMPAIGNS_SEND,
            self::TEMPLATES_READ,
            self::TEMPLATES_WRITE,
            self::TAGS_MANAGE,
            self::IMPORTS_RUN,
            self::MEMBERS_MANAGE,
            self::SETTINGS_MANAGE,
            self::BILLING_MANAGE,
        ];
    }

    /**
     * Default permission set per role. Owner gets everything regardless and
     * cannot be reduced via overrides — enforced in WorkspacePermission middleware.
     */
    public static function defaultsForRole(string $role): array
    {
        return match ($role) {
            'owner' => self::all(),
            'admin' => array_values(array_diff(self::all(), [self::BILLING_MANAGE])),
            'member' => [
                self::CONTACTS_READ,
                self::CAMPAIGNS_READ,
                self::TEMPLATES_READ,
            ],
            default => [],
        };
    }

    /**
     * Effective permissions for a workspace member: stored override if non-null,
     * else role defaults. Owners always get everything.
     */
    public static function effective(string $role, ?array $override): array
    {
        if ($role === 'owner') {
            return self::all();
        }
        if (is_array($override)) {
            return array_values(array_intersect($override, self::all()));
        }
        return self::defaultsForRole($role);
    }

    public static function isValid(string $key): bool
    {
        return in_array($key, self::all(), true);
    }
}
