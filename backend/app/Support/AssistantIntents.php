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

    public const CREATE_SEGMENT_NON_OPENERS = 'create_segment_non_openers';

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
            self::CREATE_SEGMENT_NON_OPENERS,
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
                'name' => self::CREATE_SEGMENT_NON_OPENERS,
                'description' => 'Create a saved segment of contacts who received a campaign but did not open it. Use for “create a segment for non-openers”, “segment of people who didn’t open”, or follow-ups like “create a segment for them” after a non-openers answer. Prefer this over get_non_openers when the user wants a segment created.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'campaign_id' => ['type' => 'integer'],
                        'campaign_name' => ['type' => 'string'],
                        'use_latest' => ['type' => 'boolean'],
                        'list_index' => ['type' => 'integer'],
                        'use_last_non_openers' => [
                            'type' => 'boolean',
                            'description' => 'True when the user refers to the previous non-openers result (“them”, “those people”)',
                        ],
                        'name' => [
                            'type' => 'string',
                            'description' => 'Optional segment name; default is Non-openers — {campaign}',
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
        ];
    }

    public static function systemPrompt(): string
    {
        return 'You translate workspace questions into exactly one function call. '
            .'Only use the provided functions. Prefer campaign_id when known. '
            .'If the user says "last" or "latest" campaign, set use_latest=true. '
            .'For who opened the most / top openers / email of the person who opened the most campaigns, use get_top_openers (not get_campaign_engagement). '
            .'To create a segment of non-openers (or “segment for them” after a non-openers answer), use create_segment_non_openers — not get_non_openers. '
            .'For most clickable / most clicked / top links in campaigns, use get_top_links (not get_campaign_engagement). '
            .'For listing recent campaign names (e.g. last 3 campaigns), use list_campaigns. '
            .'When the user says “campaign number 1” / “the first one” after a list, set list_index (1-based), not campaign_id. '
            .'For CSV/export of campaign recipients, opens, or non-openers, use export_campaign_recipients (not segment export). '
            .'Only use export_segment_engagement when the user names a segment. '
            .'To add/create a contact, use create_contact and fill any fields present in the message. '
            .'If they name a workspace for the new contact, set workspace_name (or use_current_workspace=true for this/current). '
            .'Do not set workspace_id or workspace_name from context — only when the user explicitly names a workspace. '
            .'Never invent a workspace name. '
            .'To create a tag, use create_tag. To tag a contact, use attach_contact_tag. '
            .'For current plan / subscription details, use get_billing_plan. '
            .'For next payment date or amount, use get_next_payment. '
            .'When the user asks how to do something (create a campaign, import contacts, set up email, etc.), use guide_howto with the closest topic. '
            .'When the user asks for a list of their workspaces or workspace names, use list_workspaces. '
            .'When the user asks which workspace THIS chat is using, or why you did not ask for a workspace, use explain_workspace — never billing intents. '
            .'Never invent IDs or email addresses. If the message is unrelated to supported intents, do not call a function.';
    }
}
