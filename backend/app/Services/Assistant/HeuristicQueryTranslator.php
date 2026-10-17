<?php

namespace App\Services\Assistant;

use App\Contracts\QueryTranslationService;
use App\Exceptions\AssistantTranslationException;
use App\Models\Workspace;
use App\Support\AssistantIntents;

/**
 * Keyword / regex translator — no external API. Used when Gemini is unavailable
 * or ASSISTANT_DRIVER=heuristic.
 */
class HeuristicQueryTranslator implements QueryTranslationService
{
    public function isAvailable(): bool
    {
        return true;
    }

    public function translate(string $question, Workspace $workspace): array
    {
        $q = trim(mb_strtolower($question));
        if ($q === '') {
            return [
                'intent' => AssistantIntents::ASSISTANT_HELP,
                'args' => [],
            ];
        }

        // Greetings / capability overview
        if (
            preg_match('/^(hi|hello|hey|howdy|yo|sup|good\s+(morning|afternoon|evening))[\s!.?]*$/u', $q)
            || $this->matches($q, [
                'what can you do', 'what do you do', 'how can you help', 'who are you',
            ])
            || in_array($q, ['help', 'help me', 'need help', 'i need help', '?', 'thanks', 'thank you', 'thx', 'ty'], true)
        ) {
            return [
                'intent' => AssistantIntents::ASSISTANT_HELP,
                'args' => [],
            ];
        }

        if ($this->matches($q, [
            'my workspaces', 'workspaces i have', 'workspaces do i have', 'workspaces do i own',
            'list workspaces', 'list my workspaces', 'show workspaces', 'show my workspaces',
            'what workspaces', 'which workspaces', 'all workspaces', 'workspace names',
            'names of the workspace', 'names of my workspace', 'what are the workspace',
            'what are my workspace', 'the workspaces i have', 'what are the workspaces',
        ]) || (
            $this->matches($q, ['workspaces'])
            && $this->matches($q, ['list', 'show', 'have', 'own', 'all', 'names', 'what are', 'which are', 'what'])
        )) {
            return [
                'intent' => AssistantIntents::LIST_WORKSPACES,
                'args' => [],
            ];
        }

        if ($this->matches($q, [
            'which workspace', 'what workspace is this', 'current workspace', 'this workspace',
            'ask me which workspace', 'didnt ask', "didn't ask", 'did not ask',
            'wrong workspace', 'other workspace', 'different workspace',
            'where was', 'where did you create',
        ]) && ! $this->matches($q, ['create contact', 'add contact', 'new contact', 'create a contact', 'add a contact', 'save contact'])) {
            return [
                'intent' => AssistantIntents::EXPLAIN_WORKSPACE,
                'args' => [],
            ];
        }

        if ($howto = $this->howtoTopic($q)) {
            return [
                'intent' => AssistantIntents::GUIDE_HOWTO,
                'args' => ['topic' => $howto],
            ];
        }

        if ($this->matches($q, [
            'next payment', 'next invoice', 'when do i pay', 'when is my payment',
            'how much do i pay', 'how much is my payment', 'how much will i pay',
            'payment amount', 'renewal', 'when is my next', 'upcoming payment',
            'next bill', 'how much is the payment',
        ])) {
            return [
                'intent' => AssistantIntents::GET_NEXT_PAYMENT,
                'args' => [],
            ];
        }

        if ($this->matches($q, [
            'current plan', 'my plan', 'what plan', 'which plan', 'subscription',
            'plan details', 'billing plan', 'what am i on', 'my subscription',
        ]) && ! $this->matches($q, ['how to', 'how do i', 'change plan', 'upgrade'])) {
            return [
                'intent' => AssistantIntents::GET_BILLING_PLAN,
                'args' => [],
            ];
        }

        if ($this->matches($q, ['export', 'csv', 'download'])) {
            if ($this->matches($q, ['segment'])) {
                return [
                    'intent' => AssistantIntents::EXPORT_SEGMENT_ENGAGEMENT,
                    'args' => $this->segmentArgs($q),
                ];
            }

            // “export last campaign recipients / opens / as csv”
            $audience = 'all';
            if ($this->matches($q, ['non-opener', 'non opener', 'nonopener', 'did not open', "didn't open", 'not open'])) {
                $audience = 'non_openers';
            } elseif ($this->matches($q, ['clicker', 'clicked', 'clicks'])) {
                $audience = 'clickers';
            } elseif ($this->matches($q, ['opener', 'opened', 'opens', 'who opened'])) {
                $audience = 'openers';
            }

            return [
                'intent' => AssistantIntents::EXPORT_CAMPAIGN_RECIPIENTS,
                'args' => array_merge($this->campaignArgs($q), ['audience' => $audience]),
            ];
        }

        // Create segment before tags/list-campaigns so “create a segment for clickers…” wins
        if ($createSegment = $this->createSegmentArgs($q)) {
            return $createSegment;
        }

        if ($this->matches($q, [
            'tag contact', 'attach tag', 'attach to tag', 'add tag to', 'add to tag',
            'assign tag', 'tag with', 'apply tag',
        ]) || (
            $this->matches($q, ['tag']) && $this->matches($q, ['contact', '@', 'email'])
            && ! $this->matches($q, ['create tag', 'new tag', 'add tag', 'segment'])
        )) {
            return [
                'intent' => AssistantIntents::ATTACH_CONTACT_TAG,
                'args' => $this->attachTagArgs($question, $q),
            ];
        }

        if ($this->matches($q, ['create tag', 'new tag', 'add tag', 'make a tag', 'create a tag'])) {
            return [
                'intent' => AssistantIntents::CREATE_TAG,
                'args' => $this->tagArgs($question, $q),
            ];
        }

        if ($this->matches($q, ['create contact', 'add contact', 'new contact', 'add a contact', 'create a contact', 'add someone', 'save contact'])) {
            $args = \App\Support\ContactFieldExtractor::fromText($question);
            if (preg_match('/\btag(?:ged)?\s+(?:as|with|:)?\s*[“"\']?([^”"\',.;\n]+)[”"\']?/i', $question, $m)) {
                $args['tag_name'] = trim($m[1]);
            }
            $args = array_merge($args, \App\Support\AssistantWorkspaceResolver::extractFromText($question));

            return [
                'intent' => AssistantIntents::CREATE_CONTACT,
                'args' => $args,
            ];
        }

        // Bare email (or contact-looking payload) → create contact
        $fields = \App\Support\ContactFieldExtractor::fromText($question);
        if (! empty($fields['email']) && (
            $this->matches($q, ['contact', 'email', 'add', 'create', 'save'])
            || preg_match('/^[^\s]+@[^\s]+$/u', trim($question))
        )) {
            $fields = array_merge($fields, \App\Support\AssistantWorkspaceResolver::extractFromText($question));

            return [
                'intent' => AssistantIntents::CREATE_CONTACT,
                'args' => $fields,
            ];
        }

        if ($this->matches($q, ['compare', 'merge', 'vs', 'versus', 'side by side'])) {
            return [
                'intent' => AssistantIntents::COMPARE_CAMPAIGNS,
                'args' => $this->compareArgs($q),
            ];
        }

        if ((
            $this->matches($q, [
                'list campaign', 'list campaigns', 'my campaigns', 'campaign names',
                'names of the', 'names of my', 'what campaigns', 'which campaigns',
                'show campaign', 'show campaigns', 'campagin', 'campagins',
            ])
            || (
                $this->matches($q, ['campaign', 'campaigns', 'campagin', 'campagins'])
                && $this->matches($q, ['last', 'recent', 'latest', 'list', 'names', 'what are', 'give me', 'show'])
            )
        ) && ! $this->matches($q, [
            'how did', 'perform', 'performance', 'open rate', 'click rate', 'engagement',
            'export', 'csv', 'non-opener', 'non opener', 'who opened', 'opened the most',
            "didn't open", 'did not open', 'didnt open', 'not open',
            'most person', 'email for the', 'email of the', 'person opened',
            'stats', 'statistics', 'report', 'clickable', 'top link', 'create campaign',
            'how to', 'how do i', 'most opens', 'top opener',
            'segment', 'clicker', 'clickers', 'opener', 'openers',
        ])) {
            $limit = 5;
            if (preg_match('/\b(?:last|recent|latest|top)\s+(\d+)\b/', $q, $m)
                || preg_match('/\b(\d+)\s+(?:last|recent|latest)\b/', $q, $m)) {
                $limit = (int) $m[1];
            }

            return [
                'intent' => AssistantIntents::LIST_CAMPAIGNS,
                'args' => [
                    'limit' => $limit,
                    'sent_only' => $this->matches($q, ['sent', 'that i sent', 'i sent']),
                ],
            ];
        }

        if ($this->matches($q, [
            'who opened the most', 'opened the most', 'most opens', 'top opener', 'top openers',
            'most opened', 'person who opened', 'people who opened the most',
            'most engaged', 'email for the most', 'email of the most', 'most person opened',
            'who opens the most', 'highest opens', 'most email opens',
        ]) && ! $this->matches($q, ['link', 'links', 'clickable', 'clicked link', 'url'])) {
            $scope = 'all_campaigns';
            $campaignArgs = $this->campaignArgs($q);
            if ($this->matches($q, ['this campaign', 'last campaign', 'latest campaign', 'campaign #', 'campaign number', 'campaign no', 'first campaign', 'second campaign', 'third campaign'])
                || ! empty($campaignArgs['list_index'])
                || ! empty($campaignArgs['campaign_id'])) {
                $scope = 'single_campaign';
            } else {
                $campaignArgs = [];
            }

            return [
                'intent' => AssistantIntents::GET_TOP_OPENERS,
                'args' => array_merge($campaignArgs, [
                    'scope' => $scope,
                    'limit' => 5,
                ]),
            ];
        }

        if ($this->matches($q, [
            'most clickable', 'most clicked', 'top link', 'top links', 'best link',
            'clickable link', 'clicked link', 'link with most', 'links with most',
            'which link', 'what link got', 'highest click', 'most clicks on',
            'popular link', 'best performing link',
        ]) || (
            $this->matches($q, ['link', 'links', 'url'])
            && $this->matches($q, ['most', 'top', 'best', 'click', 'clicks', 'clicked', 'clickable'])
        )) {
            $scope = 'all_campaigns';
            $campaignArgs = $this->campaignArgs($q);
            if ($this->matches($q, ['this campaign', 'last campaign', 'latest campaign', 'campaign #', 'campaign number', 'campaign no', 'first campaign', 'second campaign', 'third campaign'])
                || ! empty($campaignArgs['list_index'])
                || ! empty($campaignArgs['campaign_id'])
                || ! empty($campaignArgs['campaign_name'])) {
                $scope = 'single_campaign';
            } else {
                $campaignArgs = [];
            }

            return [
                'intent' => AssistantIntents::GET_TOP_LINKS,
                'args' => array_merge($campaignArgs, [
                    'scope' => $scope,
                    'limit' => 5,
                ]),
            ];
        }

        if ($this->matches($q, ['non-opener', 'non opener', 'nonopener', 'did not open', "didn't open", 'who didnt open', "who didn't open", 'not open'])) {
            return [
                'intent' => AssistantIntents::GET_NON_OPENERS,
                'args' => array_merge($this->campaignArgs($q), [
                    'include_sample' => $this->matches($q, ['list', 'who', 'sample', 'emails']),
                ]),
            ];
        }

        if ($this->matches($q, ['open rate', 'click rate', 'engagement', 'how did', 'performance', 'opens', 'clicks', 'stats', 'statistics', 'report'])) {
            return [
                'intent' => AssistantIntents::GET_CAMPAIGN_ENGAGEMENT,
                'args' => $this->campaignArgs($q),
            ];
        }

        // Unclear request → friendly help instead of a dead-end error
        return [
            'intent' => AssistantIntents::ASSISTANT_HELP,
            'args' => [],
        ];
    }

    private function howtoTopic(string $q): ?string
    {
        $isHow = $this->matches($q, [
            'how do i', 'how to', 'how can i', 'teach me', 'show me how',
            'steps to', 'guide me', 'walk me through', 'help me create',
            'help me set up', 'help me add', 'help me send', 'what are the steps',
        ]);

        if (! $isHow && ! $this->matches($q, ['create a campaign', 'send a campaign', 'make a campaign'])) {
            return null;
        }

        if ($this->matches($q, ['import', 'csv', 'upload contact', 'upload list'])) {
            return 'import_contacts';
        }
        if ($this->matches($q, ['campaign', 'send email', 'send an email'])) {
            return 'create_campaign';
        }
        if ($this->matches($q, ['tag'])) {
            return 'create_tag';
        }
        if ($this->matches($q, ['contact', 'add people', 'add someone'])) {
            return 'create_contact';
        }
        if ($this->matches($q, ['email setup', 'domain', 'dns', 'dkim', 'spf', 'sending domain'])) {
            return 'email_setup';
        }
        if ($this->matches($q, ['billing', 'upgrade', 'change plan', 'subscription', 'invoice'])) {
            return 'billing';
        }
        if ($this->matches($q, ['segment'])) {
            return 'segments';
        }
        if ($this->matches($q, ['template'])) {
            return 'templates';
        }
        if ($this->matches($q, ['report', 'opens', 'engagement stats'])) {
            return 'reports';
        }

        // Generic “how do I …” without a clear topic — default to campaign guide
        if ($isHow) {
            return 'create_campaign';
        }

        return null;
    }

    /**
     * @return array{intent: string, args: array<string, mixed>}|null
     */
    private function createSegmentArgs(string $q): ?array
    {
        $wantsSegment = $this->matches($q, [
            'create a segment', 'create segment', 'create me a segment', 'make a segment', 'make segment',
            'save a segment', 'save segment', 'build a segment', 'new segment',
            'segment for them', 'segment of them', 'segment those', 'segment for those',
        ]) || (
            $this->matches($q, ['segment'])
            && $this->matches($q, ['create', 'make', 'save', 'build'])
        );

        if (! $wantsSegment) {
            return null;
        }

        $args = [];

        $refersToThem = $this->matches($q, [
            'for them', 'of them', 'those people', 'those contacts', 'that group',
        ]) || preg_match('/\b(?:segment|audience)\s+(?:for|of)\s+(?:them|those)\b/', $q);

        $hasCampaignRef = $this->matches($q, [
            'last campaign', 'latest campaign', 'most recent campaign', 'my campaign',
            'campaign #', 'campaign number', 'campaign id', 'campaign no',
        ]) || preg_match('/\bcampaign\s+\d+/', $q) || $this->matches($q, ['campaign']);

        $withinDays = null;
        if (preg_match('/\b(?:last|past|within)\s+(\d+)\s+days?\b/', $q, $m)
            || preg_match('/\bin\s+the\s+last\s+(\d+)\s+days?\b/', $q, $m)) {
            $withinDays = max(1, min(3650, (int) $m[1]));
        } elseif (preg_match('/\b(\d+)\s+days?\b/', $q, $m) && $this->matches($q, ['last', 'past', 'within', 'in the'])) {
            $withinDays = max(1, min(3650, (int) $m[1]));
        }

        $mentionsOpen = $this->matches($q, [
            'opener', 'openers', 'who opened', 'opened the', 'did open', 'opened my', 'opened',
        ]);
        $mentionsClick = $this->matches($q, [
            'clicker', 'clickers', 'clicked', 'click link', 'clicked link', 'link click',
            'links customer', 'link customer', 'clicked a link', 'who clicked',
        ]);

        // Time window first — “opened … in the last 3 days”
        if ($withinDays !== null && ($mentionsOpen || $mentionsClick) && ! $this->matches($q, [
            'non-opener', 'non opener', 'did not open', "didn't open",
            'non-clicker', 'did not click', "didn't click",
        ])) {
            $isClick = $mentionsClick && ! $this->matches($q, ['opened', 'opener', 'openers', 'who opened', 'did open']);
            if ($hasCampaignRef) {
                $args['audience'] = $isClick ? 'clickers' : 'openers';
                $args['within_days'] = $withinDays;
            } else {
                $args['condition_type'] = 'engagement_window';
                $args['event'] = $isClick ? 'click' : 'open';
                $args['operator'] = 'did';
                $args['within_days'] = $withinDays;
            }
        } elseif ($this->matches($q, [
            'non-opener', 'non opener', 'nonopener', 'did not open', "didn't open",
            'who didnt open', "who didn't open", 'not open', 'non opens',
        ])) {
            $args['audience'] = 'non_openers';
        } elseif ($this->matches($q, [
            'non-clicker', 'non clicker', 'nonclicker', 'did not click', "didn't click",
            'who didnt click', "who didn't click", 'not click', 'never clicked that',
        ])) {
            $args['audience'] = 'non_clickers';
        } elseif ($mentionsClick) {
            $args['audience'] = 'clickers';
        } elseif ($mentionsOpen) {
            $args['audience'] = 'openers';
        } elseif ($this->matches($q, [
            'did not receive', "didn't receive", 'didnt receive',
            'who didnt receive', "who didn't receive", 'not receive',
            'except the last campaign', 'except last campaign',
            'not in the last campaign',
        ])) {
            $args['audience'] = 'not_received';
        } elseif ($this->matches($q, [
            'recipient', 'recipients', 'who received', 'received the', 'everyone who got',
        ])) {
            $args['audience'] = 'received';
        }

        // Time-window / subscribed / tag (when not a campaign audience)
        if (empty($args['audience']) && empty($args['condition_type'])) {
            if ($this->matches($q, ['never opened', 'never open'])) {
                $args['condition_type'] = 'engagement_window';
                $args['event'] = 'open';
                $args['operator'] = 'never';
            } elseif ($this->matches($q, ['never clicked', 'never click'])) {
                $args['condition_type'] = 'engagement_window';
                $args['event'] = 'click';
                $args['operator'] = 'never';
            } elseif ($this->matches($q, ['subscribed', 'new subscriber', 'recently subscribed', 'signed up'])) {
                $args['condition_type'] = 'subscribed';
                $args['within_days'] = $withinDays ?? $this->extractWithinDays($q, 7);
            } elseif (
                preg_match('/\b(?:with|has)\s+tag\s+[“"\']?([^”"\',.;\n]+)[”"\']?/iu', $q, $m)
                || preg_match('/\btagged\s+[“"\']?([^”"\',.;\n]+)[”"\']?/iu', $q, $m)
                || preg_match('/\btag\s+[“"\']([^”"\']+)[”"\']/u', $q, $m)
            ) {
                $args['condition_type'] = 'tag';
                $args['tag_name'] = trim($m[1]);
            }
        }

        if ($refersToThem && empty($args['audience']) && empty($args['condition_type']) && ! $hasCampaignRef) {
            $args['use_last_audience'] = true;
        } elseif ($refersToThem && empty($args['audience']) && empty($args['condition_type'])) {
            $args['use_last_audience'] = true;
        } elseif (! empty($args['audience']) || ($hasCampaignRef && empty($args['condition_type']))) {
            // Campaign-scoped segment — resolve campaign (defaults to latest)
            $args = array_merge($this->campaignArgs($q), $args);
            if (empty($args['audience']) && $hasCampaignRef) {
                // “create a segment for the last campaign” without audience → ask via empty audience
            }
        }

        if (preg_match('/\bnamed\s+[“"\']([^”"\']+)[”"\']/u', $q, $m)
            || preg_match('/\bcalled\s+[“"\']([^”"\']+)[”"\']/u', $q, $m)) {
            $args['name'] = trim($m[1]);
        }

        return [
            'intent' => AssistantIntents::CREATE_SEGMENT,
            'args' => $args,
        ];
    }

    private function extractWithinDays(string $q, int $default): int
    {
        if (preg_match('/\b(?:last|past|within)\s+(\d+)\s+days?\b/', $q, $m)
            || preg_match('/\b(\d+)\s+days?\b/', $q, $m)) {
            return max(1, min(3650, (int) $m[1]));
        }

        return $default;
    }

    /** @param  list<string>  $needles */
    private function matches(string $haystack, array $needles): bool
    {
        foreach ($needles as $n) {
            if (str_contains($haystack, $n)) {
                return true;
            }
        }

        return false;
    }

    /** @return array<string, mixed> */
    private function campaignArgs(string $q): array
    {
        $ordinals = [
            'first' => 1, 'second' => 2, 'third' => 3, 'fourth' => 4, 'fifth' => 5,
            '1st' => 1, '2nd' => 2, '3rd' => 3, '4th' => 4, '5th' => 5,
        ];

        if (preg_match('/\bcampaign\s+(?:number|no\.?)\s*#?\s*(\d+)\b/', $q, $m)) {
            return ['list_index' => (int) $m[1]];
        }
        if (preg_match('/\b(?:the\s+)?(\d+)(?:st|nd|rd|th)\s+campaign\b/', $q, $m)) {
            return ['list_index' => (int) $m[1]];
        }
        if (preg_match('/\b(?:the\s+)?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s+(?:one|campaign)\b/', $q, $m)) {
            return ['list_index' => $ordinals[mb_strtolower($m[1])] ?? 1];
        }
        if (preg_match('/\bnumber\s+(\d+)\b/', $q, $m) && $this->matches($q, ['campaign', 'campagin'])) {
            return ['list_index' => (int) $m[1]];
        }
        if (preg_match('/\bcampaign\s+id\s*#?\s*(\d+)\b/', $q, $m)) {
            return ['campaign_id' => (int) $m[1]];
        }
        if (preg_match('/\bcampaign\s+#(\d+)\b/', $q, $m)) {
            return ['campaign_id' => (int) $m[1]];
        }
        if ($this->matches($q, ['last', 'latest', 'most recent', 'recent'])) {
            return ['use_latest' => true];
        }

        return ['use_latest' => true];
    }

    /** @return array<string, mixed> */
    private function compareArgs(string $q): array
    {
        if (preg_match_all('/\b(\d+)\b/', $q, $m) && count($m[1]) >= 2) {
            return ['campaign_ids' => array_map('intval', array_slice($m[1], 0, 10))];
        }

        throw new AssistantTranslationException(
            'To compare campaigns, name at least two campaign IDs that share the same email design.',
            'Example: “Compare campaigns 12 and 15”.',
        );
    }

    /** @return array<string, mixed> */
    private function tagArgs(string $question, string $q): array
    {
        $args = [];
        if (preg_match('/\btag\s+(?:named|called|:)?\s*[“"\']?([^”"\',.;\n]+)[”"\']?/i', $question, $m)) {
            $args['name'] = trim($m[1]);
        } elseif (preg_match('/\b(?:create|add|new|make)(?:\s+a)?\s+tag\s+[“"\']?([^”"\',.;\n]+)[”"\']?/i', $question, $m)) {
            $args['name'] = trim($m[1]);
        }
        if (preg_match('/#([a-fA-F0-9]{6})\b/', $question, $m)) {
            $args['color'] = '#'.$m[1];
        }

        return $args;
    }

    /** @return array<string, mixed> */
    private function attachTagArgs(string $question, string $q): array
    {
        $args = \App\Support\ContactFieldExtractor::fromText($question);

        if (preg_match('/\b(?:with|as)\s+[“"\']?([^”"\'@,.;\n]+)[”"\']?\s*$/iu', $question, $m)) {
            $args['tag_name'] = trim($m[1]);
        } elseif (preg_match('/\btag(?:ged)?\s+(?:as|with)\s+[“"\']?([^”"\'@,.;\n]+)[”"\']?/iu', $question, $m)) {
            $args['tag_name'] = trim($m[1]);
        } elseif (preg_match('/\bto\s+tag\s+[“"\']?([^”"\'@,.;\n]+)[”"\']?/iu', $question, $m)) {
            $args['tag_name'] = trim($m[1]);
        }

        if (! empty($args['tag_name']) && str_contains((string) $args['tag_name'], '@')) {
            unset($args['tag_name']);
        }

        if ($this->matches($q, ['create if missing', 'create the tag', 'create tag if', 'make the tag'])) {
            $args['create_tag_if_missing'] = true;
        }

        return $args;
    }

    /** @return array<string, mixed> */
    private function segmentArgs(string $q): array
    {
        if (preg_match('/\bsegment\s+#?(\d+)\b/', $q, $m)) {
            $args = ['segment_id' => (int) $m[1]];
        } elseif (preg_match('/\bsegment\s+[“"\']?([^”"\']+)[”"\']?/u', $q, $m)) {
            $args = ['segment_name' => trim($m[1])];
        } else {
            throw new AssistantTranslationException(
                'Specify which segment to export by name or ID.',
                'Example: “Export segment VIP customers”.',
            );
        }

        if (preg_match('/\bcampaign\s+#?(\d+)\b/', $q, $m)) {
            $args['campaign_id'] = (int) $m[1];
        }

        return $args;
    }
}
