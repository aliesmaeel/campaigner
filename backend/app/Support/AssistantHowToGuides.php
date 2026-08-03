<?php

namespace App\Support;

/**
 * Product how-to guides for the statistics / workspace assistant.
 */
class AssistantHowToGuides
{
    /**
     * @return list<string>
     */
    public static function topics(): array
    {
        return array_keys(self::catalog());
    }

    /**
     * @return array{title: string, summary: string, steps: list<array{title: string, body: string, path?: string}>, links: list<array{label: string, path: string}>}
     */
    public static function for(string $topic, int|string|null $workspaceId = null): array
    {
        $catalog = self::catalog();
        $key = self::normalizeTopic($topic);
        if (! isset($catalog[$key])) {
            $key = 'create_campaign';
        }

        $guide = $catalog[$key];
        $ws = $workspaceId ? (string) $workspaceId : null;

        $steps = array_map(static function (array $step) use ($ws) {
            if ($ws && ! empty($step['path_template'])) {
                $step['path'] = str_replace('{workspaceId}', $ws, $step['path_template']);
            }
            unset($step['path_template']);

            return $step;
        }, $guide['steps']);

        $links = array_map(static function (array $link) use ($ws) {
            if ($ws && ! empty($link['path_template'])) {
                $link['path'] = str_replace('{workspaceId}', $ws, $link['path_template']);
            }
            unset($link['path_template']);

            return $link;
        }, $guide['links']);

        return [
            'topic' => $key,
            'title' => $guide['title'],
            'summary' => $guide['summary'],
            'steps' => $steps,
            'links' => $links,
        ];
    }

    public static function normalizeTopic(string $topic): string
    {
        $t = mb_strtolower(trim($topic));
        $aliases = [
            'campaign' => 'create_campaign',
            'create campaign' => 'create_campaign',
            'new campaign' => 'create_campaign',
            'send email' => 'create_campaign',
            'send campaign' => 'create_campaign',
            'contact' => 'create_contact',
            'add contact' => 'create_contact',
            'import' => 'import_contacts',
            'import contacts' => 'import_contacts',
            'csv' => 'import_contacts',
            'tag' => 'create_tag',
            'tags' => 'create_tag',
            'email setup' => 'email_setup',
            'domain' => 'email_setup',
            'dns' => 'email_setup',
            'billing' => 'billing',
            'plan' => 'billing',
            'upgrade' => 'billing',
            'subscription' => 'billing',
            'segment' => 'segments',
            'segments' => 'segments',
            'template' => 'templates',
            'templates' => 'templates',
            'report' => 'reports',
            'reports' => 'reports',
        ];

        return $aliases[$t] ?? (in_array($t, self::topics(), true) ? $t : $t);
    }

    /**
     * @return array<string, array{title: string, summary: string, steps: list<array<string, mixed>>, links: list<array<string, mixed>>}>
     */
    private static function catalog(): array
    {
        return [
            'create_campaign' => [
                'title' => 'How to create and send a campaign',
                'summary' => 'Build an email, pick recipients, then send or schedule.',
                'steps' => [
                    [
                        'title' => 'Open Campaigns',
                        'body' => 'In your workspace sidebar, click Campaigns.',
                        'path_template' => '/workspaces/{workspaceId}/campaigns',
                    ],
                    [
                        'title' => 'Click New campaign',
                        'body' => 'Enter a name and subject line, then continue to the editor.',
                    ],
                    [
                        'title' => 'Design the email',
                        'body' => 'Use the editor to build your message (or start from a template).',
                    ],
                    [
                        'title' => 'Choose recipients',
                        'body' => 'Pick tags, a segment, or rules so only the right people get the email.',
                    ],
                    [
                        'title' => 'Send or schedule',
                        'body' => 'Send now, or schedule a time. Check Reports afterward for opens and clicks.',
                        'path_template' => '/workspaces/{workspaceId}/reports',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Campaigns', 'path_template' => '/workspaces/{workspaceId}/campaigns'],
                    ['label' => 'Email setup', 'path' => '/email-setup'],
                ],
            ],
            'create_contact' => [
                'title' => 'How to add a contact',
                'summary' => 'Add one person manually, or ask me in chat: “Create a contact …”.',
                'steps' => [
                    [
                        'title' => 'Open Contacts',
                        'body' => 'Go to Contacts in the sidebar.',
                        'path_template' => '/workspaces/{workspaceId}/contacts',
                    ],
                    [
                        'title' => 'Add contact',
                        'body' => 'Click Add contact and enter at least an email (name/phone optional).',
                    ],
                    [
                        'title' => 'Or use this chat',
                        'body' => 'Say: Create a contact jane@acme.com first name Jane — I’ll ask if anything required is missing.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Contacts', 'path_template' => '/workspaces/{workspaceId}/contacts'],
                ],
            ],
            'import_contacts' => [
                'title' => 'How to import contacts',
                'summary' => 'Upload a CSV/Excel list; mapping runs in the background.',
                'steps' => [
                    [
                        'title' => 'Open Contacts',
                        'path_template' => '/workspaces/{workspaceId}/contacts',
                        'body' => 'Go to Contacts.',
                    ],
                    [
                        'title' => 'Import',
                        'body' => 'Click Import, upload CSV or Excel, map columns to email/name/tags, then start the import.',
                    ],
                    [
                        'title' => 'Wait for completion',
                        'body' => 'Large imports process in the background — stay on the page until it finishes.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Contacts', 'path_template' => '/workspaces/{workspaceId}/contacts'],
                ],
            ],
            'create_tag' => [
                'title' => 'How to create a tag and use it',
                'summary' => 'Tags group contacts for campaigns and segments.',
                'steps' => [
                    [
                        'title' => 'Open Tags',
                        'path_template' => '/workspaces/{workspaceId}/tags',
                        'body' => 'Create a tag with a clear name (e.g. VIP).',
                    ],
                    [
                        'title' => 'Attach contacts',
                        'body' => 'From Contacts, select people and add the tag — or tell me: Tag jane@acme.com with VIP.',
                    ],
                    [
                        'title' => 'Use in a campaign',
                        'body' => 'When sending, choose that tag as the audience.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Tags', 'path_template' => '/workspaces/{workspaceId}/tags'],
                ],
            ],
            'email_setup' => [
                'title' => 'How to set up sending email',
                'summary' => 'Verify your domain once for the whole account.',
                'steps' => [
                    [
                        'title' => 'Open Email setup',
                        'path' => '/email-setup',
                        'body' => 'Add your sending domain.',
                    ],
                    [
                        'title' => 'Add DNS records',
                        'body' => 'Copy the SPF/DKIM/DMARC (and any other) records into your DNS provider.',
                    ],
                    [
                        'title' => 'Verify',
                        'body' => 'Click check/verify. When active, you can send campaigns from that domain.',
                    ],
                ],
                'links' => [
                    ['label' => 'Email setup', 'path' => '/email-setup'],
                ],
            ],
            'billing' => [
                'title' => 'How to manage your plan',
                'summary' => 'View plan, change subscription, or check invoices.',
                'steps' => [
                    [
                        'title' => 'See your plan',
                        'body' => 'Ask me “What is my current plan?” or open Billing → Subscription.',
                        'path' => '/billing/subscription',
                    ],
                    [
                        'title' => 'Change plan',
                        'body' => 'Go to Billing → Plans to upgrade or schedule a downgrade.',
                        'path' => '/billing/plans',
                    ],
                    [
                        'title' => 'Invoices',
                        'body' => 'Billing history lists past payments.',
                        'path' => '/billing/history',
                    ],
                ],
                'links' => [
                    ['label' => 'Subscription', 'path' => '/billing/subscription'],
                    ['label' => 'Plans', 'path' => '/billing/plans'],
                ],
            ],
            'segments' => [
                'title' => 'How to use segments',
                'summary' => 'Segments are rule-based audiences (e.g. opened a campaign).',
                'steps' => [
                    [
                        'title' => 'Open Segments',
                        'path_template' => '/workspaces/{workspaceId}/segments',
                        'body' => 'Create a segment and add conditions.',
                    ],
                    [
                        'title' => 'Use it when sending',
                        'body' => 'In a campaign, choose that segment as the audience.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Segments', 'path_template' => '/workspaces/{workspaceId}/segments'],
                ],
            ],
            'templates' => [
                'title' => 'How to use email templates',
                'summary' => 'Save designs and reuse them in campaigns.',
                'steps' => [
                    [
                        'title' => 'Open Templates',
                        'path_template' => '/workspaces/{workspaceId}/templates',
                        'body' => 'Create or edit a template design.',
                    ],
                    [
                        'title' => 'Use in a campaign',
                        'body' => 'When creating/editing a campaign, start from that template.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Templates', 'path_template' => '/workspaces/{workspaceId}/templates'],
                ],
            ],
            'reports' => [
                'title' => 'How to read campaign reports',
                'summary' => 'See opens, clicks, and export lists after a send.',
                'steps' => [
                    [
                        'title' => 'Open Reports',
                        'path_template' => '/workspaces/{workspaceId}/reports',
                        'body' => 'Pick a sent campaign to view engagement.',
                    ],
                    [
                        'title' => 'Or ask me',
                        'body' => 'Try: “How did my last campaign perform?” or “Export last campaign recipients as CSV”.',
                    ],
                ],
                'links' => [
                    ['label' => 'Open Reports', 'path_template' => '/workspaces/{workspaceId}/reports'],
                ],
            ],
        ];
    }
}
