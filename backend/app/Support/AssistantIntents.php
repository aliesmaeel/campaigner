<?php

namespace App\Support;

class AssistantIntents
{
    public const GET_CAMPAIGN_ENGAGEMENT = 'get_campaign_engagement';

    public const GET_NON_OPENERS = 'get_non_openers';

    public const COMPARE_CAMPAIGNS = 'compare_campaigns';

    public const EXPORT_SEGMENT_ENGAGEMENT = 'export_segment_engagement';

    public const EXPORT_CAMPAIGN_RECIPIENTS = 'export_campaign_recipients';

    public const CREATE_CONTACT = 'create_contact';

    public const CREATE_TAG = 'create_tag';

    public const ATTACH_CONTACT_TAG = 'attach_contact_tag';

    public const GET_BILLING_PLAN = 'get_billing_plan';

    public const GET_NEXT_PAYMENT = 'get_next_payment';

    public const GUIDE_HOWTO = 'guide_howto';

    public const EXPLAIN_WORKSPACE = 'explain_workspace';

    public const LIST_WORKSPACES = 'list_workspaces';

    public const GET_TOP_OPENERS = 'get_top_openers';

    public const GET_TOP_LINKS = 'get_top_links';

    public const LIST_CAMPAIGNS = 'list_campaigns';

    public const CREATE_SEGMENT = 'create_segment';

    /** @deprecated Use CREATE_SEGMENT — kept for older model responses */
    public const CREATE_SEGMENT_NON_OPENERS = 'create_segment_non_openers';

    public const ASSISTANT_HELP = 'assistant_help';

    /** Free-form Gemini text when no workspace tool applies */
    public const ASSISTANT_REPLY = 'assistant_reply';

    /** @return list<string> */
    public static function all(): array
    {
        return [
            self::GET_CAMPAIGN_ENGAGEMENT,
            self::GET_NON_OPENERS,
            self::COMPARE_CAMPAIGNS,
            self::EXPORT_SEGMENT_ENGAGEMENT,
            self::EXPORT_CAMPAIGN_RECIPIENTS,
            self::CREATE_CONTACT,
            self::CREATE_TAG,
            self::ATTACH_CONTACT_TAG,
            self::GET_BILLING_PLAN,
            self::GET_NEXT_PAYMENT,
            self::GUIDE_HOWTO,
            self::EXPLAIN_WORKSPACE,
            self::LIST_WORKSPACES,
            self::GET_TOP_OPENERS,
            self::GET_TOP_LINKS,
            self::LIST_CAMPAIGNS,
            self::CREATE_SEGMENT,
            self::CREATE_SEGMENT_NON_OPENERS,
            self::ASSISTANT_HELP,
            self::ASSISTANT_REPLY,
        ];
    }

    public static function isValid(string $intent): bool
    {
        return in_array($intent, self::all(), true);
    }

    /**
     * Gemini / OpenAPI-style function declarations.
     *
     * @return list<array<string, mixed>>
     */
    public static function functionDeclarations(): array
    {
        return [
            [
                'name' => self::GET_CAMPAIGN_ENGAGEMENT,
                'description' => 'Get open/click/bounce rates and engagement summary for one campaign.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => [
                            'type' => 'integer',
                            'description' => 'Campaign ID if known',
                        ],
                        'campaign_name' => [
                            'type' => 'string',
                            'description' => 'Campaign name or partial name to look up',
                        ],
                        'use_latest' => [
                            'type' => 'boolean',
                            'description' => 'If true, use the most recently sent campaign',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::GET_NON_OPENERS,
                'description' => 'Count contacts who received a campaign but did not open it. Use only when the user wants a count or list — NOT when they ask to create a segment.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => ['type' => 'integer'],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => ['type' => 'boolean'],
                        'list_index' => ['type' => 'integer'],
                        'include_sample' => [
                            'type' => 'boolean',
                            'description' => 'If true, include a small sample of non-opener emails',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::CREATE_SEGMENT,
                'description' => 'Create a saved segment using the same condition types as the Segments UI. Use whenever the user asks to create/make/save a segment — including openers, non-openers, clickers (link clickers), non-clickers, everyone who received a campaign, everyone who did not receive a campaign, opened/clicked in the last N days, never opened/clicked, recently subscribed, or has a tag. Also use for “create a segment for them” after a report answer. Prefer this over get_non_openers when they want a segment created.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'audience' => [
                            'type' => 'string',
                            'description' => 'Campaign-scoped audience. Prefer for “clickers”, “openers”, “non-openers”, “who clicked”, “who didn’t open”, “recipients”, “did not receive”, “except the last campaign”.',
                            'enum' => ['openers', 'non_openers', 'clickers', 'non_clickers', 'received', 'not_received'],
                        ],
                        'condition_type' => [
                            'type' => 'string',
                            'description' => 'Non-campaign-specific condition when audience is not used.',
                            'enum' => ['engagement_window', 'subscribed', 'tag'],
                        ],
                        'event' => [
                            'type' => 'string',
                            'description' => 'For engagement_window: open or click',
                            'enum' => ['open', 'click'],
                        ],
                        'operator' => [
                            'type' => 'string',
                            'description' => 'For engagement_window: did (within_days) or never',
                            'enum' => ['did', 'never'],
                        ],
                        'within_days' => [
                            'type' => 'integer',
                            'description' => 'Days window for engagement_window (did), subscribed, or campaign openers/clickers (e.g. opened this campaign in the last 3 days)',
                        ],
                        'tag_name' => [
                            'type' => 'string',
                            'description' => 'Tag name for condition_type=tag',
                        ],
                        'campaign_id' => ['type' => 'integer'],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => ['type' => 'boolean'],
                        'list_index' => ['type' => 'integer'],
                        'use_last_audience' => [
                            'type' => 'boolean',
                            'description' => 'True when the user refers to the previous report result (“them”, “those people”)',
                        ],
                        'name' => [
                            'type' => 'string',
                            'description' => 'Optional segment name',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::GET_TOP_OPENERS,
                'description' => 'Find contacts who opened the most email campaigns (or opened a campaign the most). Use for “who opened the most”, “email of the person who opened the most”, “top openers”, “most engaged contact by opens”. Do NOT use get_campaign_engagement for these questions.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => [
                            'type' => 'integer',
                            'description' => 'Optional: limit to one campaign',
                        ],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => [
                            'type' => 'boolean',
                            'description' => 'If true and a single campaign is implied, use the most recently sent campaign',
                        ],
                        'list_index' => [
                            'type' => 'integer',
                            'description' => '1-based index from the last listed campaigns (“campaign number 1”)',
                        ],
                        'scope' => [
                            'type' => 'string',
                            'description' => 'all_campaigns (default) ranks by distinct campaigns opened; single_campaign ranks open events on one campaign',
                            'enum' => ['all_campaigns', 'single_campaign'],
                        ],
                        'limit' => [
                            'type' => 'integer',
                            'description' => 'How many top contacts to return (default 5, max 20)',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::GET_TOP_LINKS,
                'description' => 'Find the most clicked / most clickable links from campaign emails (link click tracking in reports). Use for “most clickable link”, “which link got the most clicks”, “top links in my campaigns”. Do NOT use get_campaign_engagement for these questions.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => ['type' => 'integer'],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => ['type' => 'boolean'],
                        'list_index' => [
                            'type' => 'integer',
                            'description' => '1-based index from the last listed campaigns (e.g. “campaign number 1”). Prefer this over campaign_id when the user refers to a numbered list item.',
                        ],
                        'scope' => [
                            'type' => 'string',
                            'enum' => ['all_campaigns', 'single_campaign'],
                        ],
                        'limit' => [
                            'type' => 'integer',
                            'description' => 'How many top links to return (default 5, max 20)',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::LIST_CAMPAIGNS,
                'description' => 'List recent campaign names in the workspace. Use for “last 3 campaigns”, “list my campaigns”, “what campaigns do I have”, “names of recent campaigns”.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'limit' => [
                            'type' => 'integer',
                            'description' => 'How many campaigns to list (default 5, max 50)',
                        ],
                        'sent_only' => [
                            'type' => 'boolean',
                            'description' => 'If true, only include campaigns that have been sent',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::COMPARE_CAMPAIGNS,
                'description' => 'Merge/compare engagement for 2+ campaigns that share the same email design.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_ids' => [
                            'type' => 'array',
                            'items' => ['type' => 'integer'],
                            'description' => 'At least two campaign IDs with the same design',
                        ],
                        'campaign_names' => [
                            'type' => 'array',
                            'items' => ['type' => 'string'],
                            'description' => 'Campaign names to resolve (same design required)',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::EXPORT_SEGMENT_ENGAGEMENT,
                'description' => 'Start an async CSV export of contacts in a named segment. Only use when the user mentions a segment.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'segment_id' => ['type' => 'integer'],
                        'segment_name' => ['type' => 'string'],
                        'campaign_id' => [
                            'type' => 'integer',
                            'description' => 'Optional campaign for opened/clicked columns',
                        ],
                        'campaign_name' => ['type' => 'string'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => self::EXPORT_CAMPAIGN_RECIPIENTS,
                'description' => 'Export campaign recipients (everyone the email was sent to) as a CSV. Use for “export recipients”, “download campaign CSV”, “export last campaign as csv”, opens/clicks recipient lists.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => ['type' => 'integer'],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => [
                            'type' => 'boolean',
                            'description' => 'If true, use the most recently sent campaign',
                        ],
                        'audience' => [
                            'type' => 'string',
                            'description' => 'Which recipients: all (default), openers, non_openers, or clickers',
                            'enum' => ['all', 'openers', 'non_openers', 'clickers'],
                        ],
                    ],
                ],
            ],
            [
                'name' => self::CREATE_CONTACT,
                'description' => 'Create a new contact. Extract email, first_name, last_name, phone, notes, optional tag_name, and workspace if the user named one (workspace_name / workspace_id) or said this/current workspace (use_current_workspace=true). Do not invent a workspace name.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'email' => ['type' => 'string'],
                        'first_name' => ['type' => 'string'],
                        'last_name' => ['type' => 'string'],
                        'phone' => ['type' => 'string'],
                        'notes' => ['type' => 'string'],
                        'tag_name' => [
                            'type' => 'string',
                            'description' => 'Optional tag to attach after creating the contact',
                        ],
                        'workspace_name' => [
                            'type' => 'string',
                            'description' => 'Target workspace name or slug if the user named one',
                        ],
                        'workspace_id' => [
                            'type' => 'integer',
                            'description' => 'Target workspace ID if known',
                        ],
                        'use_current_workspace' => [
                            'type' => 'boolean',
                            'description' => 'True when the user said this/current/here workspace',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::CREATE_TAG,
                'description' => 'Create a contact tag in the workspace. Name is required.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'name' => ['type' => 'string', 'description' => 'Tag name'],
                        'color' => ['type' => 'string', 'description' => 'Optional hex color like #6366f1'],
                        'description' => ['type' => 'string'],
                    ],
                ],
            ],
            [
                'name' => self::ATTACH_CONTACT_TAG,
                'description' => 'Attach an existing contact to an existing tag (or create the tag if create_tag_if_missing is true). Identify contact by email and tag by name.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'email' => ['type' => 'string', 'description' => 'Contact email'],
                        'contact_id' => ['type' => 'integer'],
                        'tag_name' => ['type' => 'string'],
                        'tag_id' => ['type' => 'integer'],
                        'create_tag_if_missing' => [
                            'type' => 'boolean',
                            'description' => 'If true, create the tag when it does not exist',
                        ],
                    ],
                ],
            ],
            [
                'name' => self::GET_BILLING_PLAN,
                'description' => 'Explain the account current subscription plan with details: name, price, interval, limits, features, status. Use for “what is my plan”, “current plan details”, “what plan am I on”.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ],
            [
                'name' => self::GET_NEXT_PAYMENT,
                'description' => 'When is the next subscription payment and how much. Use for “when is my next payment”, “how much do I pay”, “next invoice”, “renewal date”.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ],
            [
                'name' => self::GUIDE_HOWTO,
                'description' => 'Teach the user how to do something in the product with step-by-step instructions and links. Use when they ask how to create a campaign, add contacts, import, tags, email setup, billing, segments, templates, or reports.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'topic' => [
                            'type' => 'string',
                            'description' => 'Guide topic',
                            'enum' => [
                                'create_campaign',
                                'create_contact',
                                'import_contacts',
                                'create_tag',
                                'email_setup',
                                'billing',
                                'segments',
                                'templates',
                                'reports',
                            ],
                        ],
                    ],
                    'required' => ['topic'],
                ],
            ],
            [
                'name' => self::EXPLAIN_WORKSPACE,
                'description' => 'Explain which single workspace THIS chat is currently acting in. Use for “which workspace is this chat using?”, “why didn’t you ask which workspace?”, or “where was that contact created?”. Do NOT use this to list all workspaces.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ],
            [
                'name' => self::LIST_WORKSPACES,
                'description' => 'List the names of all workspaces the user belongs to. Use for “what are my workspaces?”, “what workspaces do I have?”, “list my workspaces”, “show workspace names”.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ],
            [
                'name' => self::ASSISTANT_HELP,
                'description' => 'Friendly welcome / capabilities overview. Prefer for “what can you do?” product capability lists. For casual greetings you may also reply in plain text instead of calling a function.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ],
        ];
    }

    public static function systemPrompt(): string
    {
        return 'You are the SwiftCampaign workspace assistant. '
            .'When the user wants a product action (reports, segments, contacts, tags, billing, how-tos, workspaces), call exactly one of the provided functions. '
            .'Prefer campaign_id when known. If they say "last" or "latest" campaign, set use_latest=true. '
            .'For who opened the most / top openers, use get_top_openers. '
            .'To create a segment, use create_segment — not get_non_openers. '
            .'For most clicked links, use get_top_links. '
            .'For listing campaigns, use list_campaigns. “Campaign number 1” → list_index (1-based). '
            .'For CSV/export of campaign recipients, use export_campaign_recipients. '
            .'Only use export_segment_engagement when they name a segment. '
            .'For contacts/tags use create_contact, create_tag, attach_contact_tag. '
            .'Do not invent workspace names or IDs from context. '
            .'For plan/payment use get_billing_plan / get_next_payment. '
            .'For how-to steps use guide_howto. '
            .'For listing workspaces use list_workspaces; for which workspace this chat uses, explain_workspace. '
            .'IMPORTANT: If no function fits (greetings, general knowledge, “what time is it?”, jokes, or anything outside workspace tools), '
            .'do NOT force a function call. Reply in plain text, briefly and helpfully (a few sentences). '
            .'Never claim you created/updated data, sent email, or changed billing unless you called a function that does that. '
            .'You may gently steer back to product help when relevant.';
    }
}
