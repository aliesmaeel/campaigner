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
            throw new AssistantTranslationException(
                'Ask about reports, billing, how-tos, contacts, or tags.',
                'Try: “What is my current plan?”, “When is my next payment?”, or “How do I create a campaign?”.',
            );
        }

        if ($this->matches($q, [
            'my workspaces', 'workspaces i have', 'workspaces do i have', 'workspaces do i own',
            'list workspaces', 'list my workspaces', 'show workspaces', 'show my workspaces',
            'what workspaces', 'which workspaces', 'all workspaces', 'workspace names',
            'names of the workspace', 'names of my workspace', 'what are the workspace',
            'what are my workspace',
        ]) || (
            $this->matches($q, ['workspaces'])
            && $this->matches($q, ['list', 'show', 'have', 'own', 'all', 'names', 'what are', 'which are'])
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

        if ($this->matches($q, [
            'tag contact', 'attach tag', 'attach to tag', 'add tag to', 'add to tag',
            'assign tag', 'tag with', 'apply tag',
        ]) || (
            $this->matches($q, ['tag']) && $this->matches($q, ['contact', '@', 'email'])
            && ! $this->matches($q, ['create tag', 'new tag', 'add tag'])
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

        // Create segment before count — “create a segment for non-openers…” / “segment for them”
        if ($createSegment = $this->createSegmentNonOpenersArgs($q)) {
            return $createSegment;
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

        throw new AssistantTranslationException(
            'I can help with reports, billing, how-to guides, contacts, and tags.',
            'Examples: “What is my current plan?”, “When is my next payment?”, “How do I create a campaign?”.',
        );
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
    private function createSegmentNonOpenersArgs(string $q): ?array
    {
        $wantsSegment = $this->matches($q, [
            'create a segment', 'create segment', 'make a segment', 'make segment',
            'save a segment', 'save segment', 'build a segment', 'new segment',
            'segment for them', 'segment of them', 'segment those', 'segment for those',
        ]) || (
            $this->matches($q, ['segment'])
            && $this->matches($q, ['create', 'make', 'save', 'build'])
        );

        if (! $wantsSegment) {
            return null;
        }

        $nonOpeners = $this->matches($q, [
            'non-opener', 'non opener', 'nonopener', 'did not open', "didn't open",
            'who didnt open', "who didn't open", 'not open', 'non opens', 'never opened',
        ]);

        $refersToThem = $this->matches($q, [
            'for them', 'of them', 'those people', 'those contacts', 'that group',
            'those non', 'the non-opener', 'the non opener',
        ]) || preg_match('/\b(?:segment|audience)\s+(?:for|of)\s+(?:them|those)\b/', $q);

        if (! $nonOpeners && ! $refersToThem) {
            return null;
        }

        $args = [];
        if ($refersToThem && ! $this->matches($q, [
            'last campaign', 'latest campaign', 'most recent campaign',
            'campaign #', 'campaign number', 'campaign id', 'campaign no',
        ]) && ! preg_match('/\bcampaign\s+\d+/', $q)) {
            $args['use_last_non_openers'] = true;
        } else {
            $args = $this->campaignArgs($q);
        }

        if (preg_match('/\bnamed\s+[“"\']([^”"\']+)[”"\']/u', $q, $m)
            || preg_match('/\bcalled\s+[“"\']([^”"\']+)[”"\']/u', $q, $m)) {
            $args['name'] = trim($m[1]);
        }

        return [
            'intent' => AssistantIntents::CREATE_SEGMENT_NON_OPENERS,
            'args' => $args,
        ];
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
