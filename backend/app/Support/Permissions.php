<?php

namespace App\Support;

class Permissions
{
    // Contacts
    public const CONTACTS_READ   = 'contacts.read';
    public const CONTACTS_WRITE  = 'contacts.write';
    public const CONTACTS_DELETE = 'contacts.delete';
    public const CONTACTS_EXPORT = 'contacts.export';

    // Tags
    public const TAGS_READ   = 'tags.read';
    public const TAGS_WRITE  = 'tags.write';
    public const TAGS_DELETE = 'tags.delete';

    // Segments (behavioral audiences)
    public const SEGMENTS_READ   = 'segments.read';
    public const SEGMENTS_WRITE  = 'segments.write';
    public const SEGMENTS_DELETE = 'segments.delete';

    // Imports
    public const IMPORTS_READ   = 'imports.read';
    public const IMPORTS_WRITE  = 'imports.write';
    public const IMPORTS_DELETE = 'imports.delete';

    // Campaigns
    public const CAMPAIGNS_READ   = 'campaigns.read';
    public const CAMPAIGNS_WRITE  = 'campaigns.write';
    public const CAMPAIGNS_DELETE = 'campaigns.delete';
    public const CAMPAIGNS_SEND   = 'campaigns.send';

    // Newsletters
    public const NEWSLETTERS_READ   = 'newsletters.read';
    public const NEWSLETTERS_WRITE  = 'newsletters.write';
    public const NEWSLETTERS_DELETE = 'newsletters.delete';
    public const NEWSLETTERS_SEND   = 'newsletters.send';

    // Test emails
    public const TEST_EMAILS_READ   = 'test_emails.read';
    public const TEST_EMAILS_WRITE  = 'test_emails.write';
    public const TEST_EMAILS_DELETE = 'test_emails.delete';
    public const TEST_EMAILS_SEND   = 'test_emails.send';

    // Reports (engagement / analytics)
    public const REPORTS_READ = 'reports.read';

    // Statistics assistant (NL → structured report queries)
    public const ASSISTANT_USE = 'assistant.use';

    // Templates & assets
    public const TEMPLATES_READ   = 'templates.read';
    public const TEMPLATES_WRITE  = 'templates.write';
    public const TEMPLATES_DELETE = 'templates.delete';

    // Team members
    public const MEMBERS_READ   = 'members.read';
    public const MEMBERS_WRITE  = 'members.write';
    public const MEMBERS_DELETE = 'members.delete';

    // Integrations (API keys, form submissions, rate limits)
    public const INTEGRATIONS_READ   = 'integrations.read';
    public const INTEGRATIONS_WRITE  = 'integrations.write';
    public const INTEGRATIONS_DELETE = 'integrations.delete';

    // Landing pages
    public const PAGES_READ   = 'pages.read';
    public const PAGES_WRITE  = 'pages.write';
    public const PAGES_DELETE = 'pages.delete';

    // GDPR workspace settings
    public const GDPR_READ  = 'gdpr.read';
    public const GDPR_WRITE = 'gdpr.write';

    // Billing (account subscription)
    public const BILLING_READ  = 'billing.read';
    public const BILLING_WRITE = 'billing.write';

    // Email sending domain (SES setup)
    public const SENDING_READ  = 'sending.read';
    public const SENDING_WRITE = 'sending.write';

    // Workspace settings (delete is account-owner only — not assignable)
    public const WORKSPACES_READ   = 'workspaces.read';
    public const WORKSPACES_WRITE  = 'workspaces.write';

    // Account usage dashboard
    public const USAGE_READ = 'usage.read';

    public static function all(): array
    {
        return [
            self::CONTACTS_READ,
            self::CONTACTS_WRITE,
            self::CONTACTS_DELETE,
            self::CONTACTS_EXPORT,
            self::TAGS_READ,
            self::TAGS_WRITE,
            self::TAGS_DELETE,
            self::SEGMENTS_READ,
            self::SEGMENTS_WRITE,
            self::SEGMENTS_DELETE,
            self::IMPORTS_READ,
            self::IMPORTS_WRITE,
            self::IMPORTS_DELETE,
            self::CAMPAIGNS_READ,
            self::CAMPAIGNS_WRITE,
            self::CAMPAIGNS_DELETE,
            self::CAMPAIGNS_SEND,
            self::NEWSLETTERS_READ,
            self::NEWSLETTERS_WRITE,
            self::NEWSLETTERS_DELETE,
            self::NEWSLETTERS_SEND,
            self::TEST_EMAILS_READ,
            self::TEST_EMAILS_WRITE,
            self::TEST_EMAILS_DELETE,
            self::TEST_EMAILS_SEND,
            self::REPORTS_READ,
            self::ASSISTANT_USE,
            self::TEMPLATES_READ,
            self::TEMPLATES_WRITE,
            self::TEMPLATES_DELETE,
            self::MEMBERS_READ,
            self::MEMBERS_WRITE,
            self::MEMBERS_DELETE,
            self::INTEGRATIONS_READ,
            self::INTEGRATIONS_WRITE,
            self::INTEGRATIONS_DELETE,
            self::PAGES_READ,
            self::PAGES_WRITE,
            self::PAGES_DELETE,
            self::GDPR_READ,
            self::GDPR_WRITE,
            self::BILLING_READ,
            self::BILLING_WRITE,
            self::SENDING_READ,
            self::SENDING_WRITE,
            self::WORKSPACES_READ,
            self::WORKSPACES_WRITE,
            self::USAGE_READ,
        ];
    }

    /**
     * Permission groups for the team permissions UI.
     *
     * @return array<string, array{label: string, permissions: list<string>}>
     */
    public static function groups(): array
    {
        return [
            'contacts' => [
                'label' => 'Contacts',
                'permissions' => [self::CONTACTS_READ, self::CONTACTS_WRITE, self::CONTACTS_DELETE, self::CONTACTS_EXPORT],
            ],
            'tags' => [
                'label' => 'Tags',
                'permissions' => [self::TAGS_READ, self::TAGS_WRITE, self::TAGS_DELETE],
            ],
            'segments' => [
                'label' => 'Segments',
                'permissions' => [self::SEGMENTS_READ, self::SEGMENTS_WRITE, self::SEGMENTS_DELETE],
            ],
            'imports' => [
                'label' => 'Imports',
                'permissions' => [self::IMPORTS_READ, self::IMPORTS_WRITE, self::IMPORTS_DELETE],
            ],
            'campaigns' => [
                'label' => 'Campaigns',
                'permissions' => [self::CAMPAIGNS_READ, self::CAMPAIGNS_WRITE, self::CAMPAIGNS_DELETE, self::CAMPAIGNS_SEND],
            ],
            'newsletters' => [
                'label' => 'Newsletters',
                'permissions' => [self::NEWSLETTERS_READ, self::NEWSLETTERS_WRITE, self::NEWSLETTERS_DELETE, self::NEWSLETTERS_SEND],
            ],
            'test_emails' => [
                'label' => 'Test emails',
                'permissions' => [self::TEST_EMAILS_READ, self::TEST_EMAILS_WRITE, self::TEST_EMAILS_DELETE, self::TEST_EMAILS_SEND],
            ],
            'reports' => [
                'label' => 'Reports',
                'permissions' => [self::REPORTS_READ, self::ASSISTANT_USE],
            ],
            'templates' => [
                'label' => 'Templates',
                'permissions' => [self::TEMPLATES_READ, self::TEMPLATES_WRITE, self::TEMPLATES_DELETE],
            ],
            'members' => [
                'label' => 'Team members',
                'permissions' => [self::MEMBERS_READ, self::MEMBERS_WRITE, self::MEMBERS_DELETE],
            ],
            'integrations' => [
                'label' => 'Integrations',
                'permissions' => [self::INTEGRATIONS_READ, self::INTEGRATIONS_WRITE, self::INTEGRATIONS_DELETE],
            ],
            'pages' => [
                'label' => 'Landing pages',
                'permissions' => [self::PAGES_READ, self::PAGES_WRITE, self::PAGES_DELETE],
            ],
            'gdpr' => [
                'label' => 'GDPR',
                'permissions' => [self::GDPR_READ, self::GDPR_WRITE],
            ],
            'billing' => [
                'label' => 'Billing',
                'permissions' => [self::BILLING_READ, self::BILLING_WRITE],
            ],
            'sending' => [
                'label' => 'Email setup',
                'permissions' => [self::SENDING_READ, self::SENDING_WRITE],
            ],
            'workspaces' => [
                'label' => 'Workspaces',
                'permissions' => [self::WORKSPACES_READ, self::WORKSPACES_WRITE],
            ],
            'usage' => [
                'label' => 'Usage',
                'permissions' => [self::USAGE_READ],
            ],
        ];
    }

    public static function label(string $key): string
    {
        return match ($key) {
            self::CONTACTS_READ => 'View contacts',
            self::CONTACTS_WRITE => 'Create & edit contacts',
            self::CONTACTS_DELETE => 'Delete contacts',
            self::CONTACTS_EXPORT => 'Export contacts',
            self::TAGS_READ => 'View tags',
            self::TAGS_WRITE => 'Create & edit tags',
            self::TAGS_DELETE => 'Delete tags',
            self::SEGMENTS_READ => 'View segments',
            self::SEGMENTS_WRITE => 'Create & edit segments',
            self::SEGMENTS_DELETE => 'Delete segments',
            self::IMPORTS_READ => 'View imports',
            self::IMPORTS_WRITE => 'Run imports',
            self::IMPORTS_DELETE => 'Cancel & delete imports',
            self::CAMPAIGNS_READ => 'View campaigns',
            self::CAMPAIGNS_WRITE => 'Create & edit campaigns',
            self::CAMPAIGNS_DELETE => 'Delete campaigns',
            self::CAMPAIGNS_SEND => 'Send & schedule campaigns',
            self::NEWSLETTERS_READ => 'View newsletters',
            self::NEWSLETTERS_WRITE => 'Create & edit newsletters',
            self::NEWSLETTERS_DELETE => 'Delete newsletters',
            self::NEWSLETTERS_SEND => 'Send newsletters',
            self::TEST_EMAILS_READ => 'View test emails',
            self::TEST_EMAILS_WRITE => 'Create & edit test emails',
            self::TEST_EMAILS_DELETE => 'Delete test emails',
            self::TEST_EMAILS_SEND => 'Send test emails',
            self::REPORTS_READ => 'View reports & exports',
            self::ASSISTANT_USE => 'Use statistics assistant',
            self::TEMPLATES_READ => 'View templates',
            self::TEMPLATES_WRITE => 'Create & edit templates',
            self::TEMPLATES_DELETE => 'Delete templates',
            self::MEMBERS_READ => 'View team members',
            self::MEMBERS_WRITE => 'Invite & edit members',
            self::MEMBERS_DELETE => 'Remove members & invites',
            self::INTEGRATIONS_READ => 'View integrations',
            self::INTEGRATIONS_WRITE => 'Create & edit integrations',
            self::INTEGRATIONS_DELETE => 'Revoke integrations',
            self::PAGES_READ => 'View landing pages',
            self::PAGES_WRITE => 'Create & edit landing pages',
            self::PAGES_DELETE => 'Delete landing pages',
            self::GDPR_READ => 'View GDPR settings',
            self::GDPR_WRITE => 'Manage GDPR settings',
            self::BILLING_READ => 'View billing',
            self::BILLING_WRITE => 'Manage billing & subscription',
            self::SENDING_READ => 'View email setup',
            self::SENDING_WRITE => 'Manage email setup',
            self::WORKSPACES_READ => 'View workspace',
            self::WORKSPACES_WRITE => 'Edit workspace',
            self::USAGE_READ => 'View usage',
            default => $key,
        };
    }

    /**
     * Map legacy permission keys stored before the CRUD expansion.
     *
     * @return list<string>
     */
    public static function expandKey(string $key): array
    {
        return match ($key) {
            'tags.manage' => [self::TAGS_READ, self::TAGS_WRITE, self::TAGS_DELETE],
            'imports.run' => [self::IMPORTS_READ, self::IMPORTS_WRITE],
            'members.manage' => [self::MEMBERS_READ, self::MEMBERS_WRITE, self::MEMBERS_DELETE],
            'settings.manage' => [
                self::INTEGRATIONS_READ, self::INTEGRATIONS_WRITE, self::INTEGRATIONS_DELETE,
                self::PAGES_READ, self::PAGES_WRITE, self::PAGES_DELETE,
                self::GDPR_READ, self::GDPR_WRITE,
                self::WORKSPACES_WRITE,
            ],
            'billing.manage' => [self::BILLING_READ, self::BILLING_WRITE],
            'workspaces.delete' => [],
            default => in_array($key, self::all(), true) ? [$key] : [],
        };
    }

    /**
     * @param  list<string>  $keys
     * @return list<string>
     */
    public static function expand(array $keys): array
    {
        $expanded = [];
        foreach ($keys as $key) {
            $expanded = array_merge($expanded, self::expandKey($key));
        }

        return array_values(array_unique(array_intersect($expanded, self::all())));
    }

    public static function defaultsForRole(string $role): array
    {
        return match ($role) {
            'owner' => self::all(),
            'admin' => array_values(array_diff(self::all(), [
                self::BILLING_WRITE,
            ])),
            'member' => [
                self::CONTACTS_READ,
                self::TAGS_READ,
                self::SEGMENTS_READ,
                self::CAMPAIGNS_READ,
                self::NEWSLETTERS_READ,
                self::TEST_EMAILS_READ,
                self::REPORTS_READ,
                // assistant.use off for members (mirrors billing.write — opt-in via override)
                self::TEMPLATES_READ,
                self::PAGES_READ,
                self::WORKSPACES_READ,
                self::USAGE_READ,
            ],
            default => [],
        };
    }

    public static function effective(string $role, ?array $override): array
    {
        if ($role === 'owner') {
            return self::all();
        }
        if (is_array($override)) {
            return self::expand($override);
        }

        return self::defaultsForRole($role);
    }

    public static function isValid(string $key): bool
    {
        return in_array($key, self::all(), true);
    }

    /**
     * Account-scoped routes: user has permission on any workspace membership.
     */
    public static function userHasAny(\App\Models\User $user, string $permission): bool
    {
        if ($user->isSuperAdmin()) {
            return true;
        }

        return $user->workspaceUsers()
            ->get()
            ->contains(fn ($wu) => in_array($permission, $wu->effectivePermissions(), true));
    }

    /**
     * @param  list<string>  $permissions
     */
    public static function userHasAnyOf(\App\Models\User $user, array $permissions): bool
    {
        foreach ($permissions as $permission) {
            if (self::userHasAny($user, $permission)) {
                return true;
            }
        }

        return false;
    }
}
