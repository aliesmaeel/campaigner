<?php

namespace App\Services\Assistant;

use App\Contracts\QueryTranslationService;
use App\Exceptions\AssistantTranslationException;
use App\Models\AssistantQueryLog;
use App\Models\User;
use App\Models\Workspace;
use App\Support\AssistantIntents;
use App\Support\AssistantPendingAction;
use App\Support\ContactFieldExtractor;
use App\Support\Demo;
use App\Support\Permissions;

class AssistantService
{
    public function __construct(
        private QueryTranslationService $translator,
        private AssistantQueryExecutor $executor,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function query(string $question, Workspace $workspace, User $user): array
    {
        if (Demo::isDemoUser($user)) {
            throw new AssistantTranslationException(
                'The workspace assistant isn’t available in demo mode.',
                'Create a free account to ask about reports, segments, billing, and more.',
                403,
            );
        }

        $question = trim($question);
        if (mb_strlen($question) > 2000) {
            throw new AssistantTranslationException('Question is too long (max 2000 characters).');
        }

        $lower = mb_strtolower($question);
        if ($this->isCancelPending($lower)) {
            AssistantPendingAction::clear($workspace, $user);

            return [
                'intent' => null,
                'args' => [],
                'result' => [
                    'type' => 'cancelled',
                    'pending' => null,
                    'answer' => 'Okay — cancelled. What would you like to do next?',
                ],
            ];
        }

        $pending = AssistantPendingAction::get($workspace, $user);
        $pendingType = is_array($pending) ? ($pending['type'] ?? null) : null;

        if (in_array($pendingType, ['create_contact', 'create_tag', 'attach_contact_tag'], true)) {
            $awaiting = is_array($pending) ? ($pending['awaiting'] ?? null) : null;
            $isWorkspaceReply = $pendingType === 'create_contact' && $awaiting === 'workspace';
            if ($this->looksLikeReportQuestion($lower)
                && ! $this->looksLikeContactDetails($question)
                && ! $this->looksLikeTagReply($lower, $pendingType)
                && ! $isWorkspaceReply
                && ! $this->looksLikeWorkspaceReply($lower)) {
                AssistantPendingAction::clear($workspace, $user);
            } else {
                return $this->continuePending($question, $pending, $workspace, $user);
            }
        }

        try {
            $translated = $this->translator->translate($question, $workspace);
        } catch (AssistantTranslationException $e) {
            $fields = ContactFieldExtractor::fromText($question);
            if (! empty($fields) && $this->looksLikeCreateContact($lower)) {
                $translated = ['intent' => AssistantIntents::CREATE_CONTACT, 'args' => $fields];
            } else {
                $this->log($workspace, $user, $question, null, null, false, $e->getMessage());
                throw $e;
            }
        }

        $intent = (string) ($translated['intent'] ?? '');
        $args = is_array($translated['args'] ?? null) ? $translated['args'] : [];
        [$intent, $args] = $this->normalizeCreateSegmentIntent($question, $intent, $args);
        [$intent, $args] = $this->normalizeListWorkspacesIntent($question, $intent, $args);
        $args['_raw'] = $question;

        if (! AssistantIntents::isValid($intent)) {
            $this->log($workspace, $user, $question, $intent ?: null, $args, false, 'Invalid intent');
            throw new AssistantTranslationException(
                'That mapped to an unsupported action.',
                'Try a report question, “Create a contact”, “Create tag VIP”, or “Tag jane@acme.com with VIP”.',
            );
        }

        $this->assertIntentPermissions($intent, $args, $workspace, $user);
        $this->assertDemoAllowsIntent($intent, $user);

        try {
            $result = $this->executor->execute($intent, $args, $workspace, $user);
        } catch (AssistantTranslationException $e) {
            $this->log($workspace, $user, $question, $intent, $args, false, $e->getMessage());
            throw $e;
        } catch (\Throwable $e) {
            $this->log($workspace, $user, $question, $intent, $args, false, $e->getMessage());
            throw new AssistantTranslationException(
                'Could not run that request.',
                'Try rephrasing, or check that the details are valid.',
                500,
            );
        }

        $this->log($workspace, $user, $question, $intent, $args, true, null);

        return [
            'intent' => $intent,
            'args' => array_diff_key($args, ['_raw' => true]),
            'result' => $result,
        ];
    }

    public function clearPending(Workspace $workspace, User $user): void
    {
        if (Demo::isDemoUser($user)) {
            return;
        }

        AssistantPendingAction::clear($workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $pending
     * @return array<string, mixed>
     */
    private function continuePending(string $question, array $pending, Workspace $workspace, User $user): array
    {
        $type = (string) ($pending['type'] ?? '');
        $draft = is_array($pending['draft'] ?? null) ? $pending['draft'] : [];
        $awaiting = is_string($pending['awaiting'] ?? null) ? $pending['awaiting'] : null;
        $incoming = ContactFieldExtractor::fromText($question);
        $incoming['_raw'] = $question;

        if ($type === 'create_contact') {
            $this->assertDemoAllowsIntent(AssistantIntents::CREATE_CONTACT, $user);
            // Write permission is enforced on the target workspace inside the executor once resolved.
            try {
                $translated = $this->translator->translate($question, $workspace);
                if (($translated['intent'] ?? null) === AssistantIntents::CREATE_CONTACT
                    && is_array($translated['args'] ?? null)) {
                    $incoming = array_merge($incoming, $translated['args']);
                }
            } catch (AssistantTranslationException) {
            }
            $wsHints = \App\Support\AssistantWorkspaceResolver::extractFromText($question);
            if ($wsHints !== []) {
                $incoming = array_merge($incoming, $wsHints);
            }
            $result = $this->executor->continueCreateContact($draft, $incoming, $workspace, $user, $awaiting);
            $intent = AssistantIntents::CREATE_CONTACT;
        } elseif ($type === 'create_tag') {
            $this->assertDemoAllowsIntent(AssistantIntents::CREATE_TAG, $user);
            $this->assertPermission($workspace, $user, Permissions::TAGS_WRITE);
            if (preg_match('/\btag\s+(?:named|called|:)?\s*[“"\']?([^”"\',.;\n]+)[”"\']?/i', $question, $m)) {
                $incoming['name'] = trim($m[1]);
            }
            $result = $this->executor->continueCreateTag($draft, $incoming, $workspace, $user, $awaiting);
            $intent = AssistantIntents::CREATE_TAG;
        } elseif ($type === 'attach_contact_tag') {
            $this->assertDemoAllowsIntent(AssistantIntents::ATTACH_CONTACT_TAG, $user);
            $this->assertPermission($workspace, $user, Permissions::CONTACTS_WRITE);
            $this->assertPermission($workspace, $user, Permissions::TAGS_WRITE);
            if (preg_match('/\b(?:with|as)\s+[“"\']?([^”"\'@,.;\n]+)[”"\']?\s*$/iu', $question, $m)) {
                $incoming['tag_name'] = trim($m[1]);
            } elseif (preg_match('/\btag(?:ged)?\s+(?:as|with)\s+[“"\']?([^”"\'@,.;\n]+)[”"\']?/iu', $question, $m)) {
                $incoming['tag_name'] = trim($m[1]);
            }
            $result = $this->executor->continueAttachContactTag($draft, $incoming, $workspace, $user, $awaiting);
            $intent = AssistantIntents::ATTACH_CONTACT_TAG;
        } else {
            AssistantPendingAction::clear($workspace, $user);
            throw new AssistantTranslationException('That draft expired. Please start again.');
        }

        $this->log($workspace, $user, $question, $intent, $result['pending']['draft'] ?? $draft, true, null);

        return [
            'intent' => $intent,
            'args' => array_diff_key($incoming, ['_raw' => true]),
            'result' => $result,
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     */
    private function assertIntentPermissions(string $intent, array $args, Workspace $workspace, User $user): void
    {
        if (in_array($intent, [
            AssistantIntents::EXPORT_SEGMENT_ENGAGEMENT,
            AssistantIntents::EXPORT_CAMPAIGN_RECIPIENTS,
        ], true)) {
            $this->assertPermission($workspace, $user, Permissions::CONTACTS_EXPORT);
            if ($intent === AssistantIntents::EXPORT_SEGMENT_ENGAGEMENT
                && (! empty($args['segment_id']) || ! empty($args['segment_name']))) {
                $this->assertPermission($workspace, $user, Permissions::SEGMENTS_READ);
            }
        }

        if ($intent === AssistantIntents::CREATE_CONTACT) {
            // contacts.write / tags.write are enforced on the target workspace after resolve
            // inside AssistantQueryExecutor.
        }

        if ($intent === AssistantIntents::CREATE_TAG) {
            $this->assertPermission($workspace, $user, Permissions::TAGS_WRITE);
        }

        if ($intent === AssistantIntents::CREATE_SEGMENT
            || $intent === AssistantIntents::CREATE_SEGMENT_NON_OPENERS) {
            $this->assertPermission($workspace, $user, Permissions::SEGMENTS_WRITE);
        }

        if ($intent === AssistantIntents::ATTACH_CONTACT_TAG) {
            $this->assertPermission($workspace, $user, Permissions::CONTACTS_WRITE);
            $this->assertPermission($workspace, $user, Permissions::TAGS_WRITE);
        }

        if (in_array($intent, [
            AssistantIntents::GET_BILLING_PLAN,
            AssistantIntents::GET_NEXT_PAYMENT,
        ], true)) {
            if (! Permissions::userHasAnyOf($user, [Permissions::BILLING_READ, Permissions::USAGE_READ])) {
                throw new AssistantTranslationException(
                    'You do not have permission to view billing.',
                    null,
                    403,
                );
            }
        }
    }

    private function assertPermission(Workspace $workspace, User $user, string $permission): void
    {
        if ($user->isSuperAdmin() || $workspace->owner_id === $user->id) {
            return;
        }

        $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
        if (! $member || ! in_array($permission, $member->effectivePermissions(), true)) {
            throw new AssistantTranslationException(
                'You do not have permission for that action.',
                null,
                403,
            );
        }
    }

    private function assertDemoAllowsIntent(string $intent, User $user): void
    {
        if (! Demo::isDemoUser($user)) {
            return;
        }

        $blocked = [
            AssistantIntents::CREATE_CONTACT,
            AssistantIntents::CREATE_TAG,
            AssistantIntents::ATTACH_CONTACT_TAG,
            AssistantIntents::CREATE_SEGMENT,
            AssistantIntents::CREATE_SEGMENT_NON_OPENERS,
            AssistantIntents::EXPORT_SEGMENT_ENGAGEMENT,
            AssistantIntents::EXPORT_CAMPAIGN_RECIPIENTS,
        ];

        if (in_array($intent, $blocked, true)) {
            throw new AssistantTranslationException(
                'Demo mode is read-only — I can’t create segments, contacts, tags, or exports here.',
                'Try “Who didn’t open the last campaign?”, “List my campaigns”, or “How do I create a segment?”.',
                403,
            );
        }
    }

    private function isCancelPending(string $lower): bool
    {
        return in_array($lower, ['cancel', 'nevermind', 'never mind', 'stop', 'abort'], true)
            || str_starts_with($lower, 'cancel ');
    }

    private function looksLikeReportQuestion(string $lower): bool
    {
        foreach (['export', 'csv', 'open rate', 'click rate', 'non-opener', 'non opener', 'compare', 'engagement', 'how did', 'create a segment', 'segment for'] as $n) {
            if (str_contains($lower, $n)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Prefer create_segment when the user clearly asked to create a segment
     * (Gemini may still call get_non_openers or the old create_segment_non_openers).
     *
     * @param  array<string, mixed>  $args
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function normalizeCreateSegmentIntent(string $question, string $intent, array $args): array
    {
        $q = mb_strtolower($question);
        $wantsSegment = str_contains($q, 'segment') && (
            str_contains($q, 'create')
            || str_contains($q, 'make')
            || str_contains($q, 'save')
            || str_contains($q, 'build')
        );
        if (! $wantsSegment) {
            return [$intent, $args];
        }

        $audience = null;
        if (str_contains($q, 'non-opener') || str_contains($q, 'non opener') || str_contains($q, 'nonopener')
            || str_contains($q, 'did not open') || str_contains($q, "didn't open") || str_contains($q, 'didnt open')) {
            $audience = 'non_openers';
        } elseif (str_contains($q, 'non-clicker') || str_contains($q, 'non clicker')
            || str_contains($q, 'did not click') || str_contains($q, "didn't click")) {
            $audience = 'non_clickers';
        } elseif (str_contains($q, 'clicker') || str_contains($q, 'clicked') || str_contains($q, 'link click')
            || str_contains($q, 'links customer') || str_contains($q, 'click link')) {
            $audience = 'clickers';
        } elseif (str_contains($q, 'opener') || str_contains($q, 'who opened') || preg_match('/\bopened\b/', $q)) {
            if (! str_contains($q, 'opened in the last') && ! str_contains($q, 'opened in last')) {
                $audience = 'openers';
            }
        } elseif (str_contains($q, 'did not receive') || str_contains($q, "didn't receive")
            || str_contains($q, 'didnt receive') || str_contains($q, 'except the last campaign')
            || str_contains($q, 'except last campaign')) {
            $audience = 'not_received';
        } elseif (str_contains($q, 'recipient') || str_contains($q, 'who received')) {
            $audience = 'received';
        }

        $refersToThem = (bool) preg_match('/\b(?:for|of)\s+(?:them|those)\b/', $q)
            || str_contains($q, 'those people')
            || str_contains($q, 'those contacts')
            || str_contains($q, 'that group');

        $hasCondition = $audience !== null
            || str_contains($q, 'subscribed')
            || str_contains($q, 'never opened')
            || str_contains($q, 'never clicked')
            || str_contains($q, 'tag')
            || $refersToThem;

        if (! $hasCondition) {
            return [$intent, $args];
        }

        if (in_array($intent, [
            AssistantIntents::GET_NON_OPENERS,
            AssistantIntents::CREATE_SEGMENT_NON_OPENERS,
            '',
        ], true) || ! AssistantIntents::isValid($intent)) {
            $intent = AssistantIntents::CREATE_SEGMENT;
        } elseif ($intent !== AssistantIntents::CREATE_SEGMENT) {
            return [$intent, $args];
        }

        if ($audience !== null && empty($args['audience'])) {
            $args['audience'] = $audience;
        }
        if (! empty($args['use_last_non_openers'])) {
            $args['use_last_audience'] = true;
        }
        if ($refersToThem && empty($args['audience']) && empty($args['condition_type'])
            && empty($args['campaign_id']) && empty($args['campaign_name']) && empty($args['list_index'])) {
            $args['use_last_audience'] = true;
            unset($args['use_latest']);
        }

        return [$intent, $args];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function normalizeListWorkspacesIntent(string $question, string $intent, array $args): array
    {
        $q = mb_strtolower($question);
        $asksList = str_contains($q, 'workspaces') && (
            str_contains($q, 'what')
            || str_contains($q, 'which')
            || str_contains($q, 'list')
            || str_contains($q, 'show')
            || str_contains($q, 'have')
            || str_contains($q, 'own')
            || str_contains($q, 'names')
            || str_contains($q, 'all')
        );

        if (! $asksList) {
            return [$intent, $args];
        }

        // “what workspace is this” is explain, not list
        if (preg_match('/\bwhat(?:\'s| is)?\s+(?:the\s+)?(?:current\s+)?workspace\b/', $q)
            || str_contains($q, 'this workspace')
            || str_contains($q, 'which workspace is this')
            || str_contains($q, 'current workspace')) {
            return [$intent, $args];
        }

        if ($intent === AssistantIntents::EXPLAIN_WORKSPACE || $intent === '' || ! AssistantIntents::isValid($intent)) {
            return [AssistantIntents::LIST_WORKSPACES, $args];
        }

        return [$intent, $args];
    }

    private function looksLikeCreateContact(string $lower): bool
    {
        foreach (['create contact', 'add contact', 'new contact', 'add a contact', 'create a contact'] as $n) {
            if (str_contains($lower, $n)) {
                return true;
            }
        }

        return false;
    }

    private function looksLikeContactDetails(string $question): bool
    {
        return ContactFieldExtractor::fromText($question) !== [];
    }

    private function looksLikeWorkspaceReply(string $lower): bool
    {
        if (in_array($lower, ['this', 'this one', 'current', 'here', 'same', 'this workspace', 'current workspace'], true)) {
            return true;
        }

        // Short bare workspace name replies while awaiting workspace choice
        return (bool) preg_match('/^[\w\s#-]{1,80}$/u', $lower)
            && ! $this->looksLikeReportQuestion($lower)
            && ! str_contains($lower, '@');
    }

    private function looksLikeTagReply(string $lower, string $pendingType): bool
    {
        if ($pendingType === 'attach_contact_tag') {
            return in_array($lower, ['yes', 'y', 'no', 'n', 'create', 'create it', 'ok', 'sure'], true)
                || str_contains($lower, 'tag');
        }

        return $pendingType === 'create_tag';
    }

    /**
     * @param  array<string, mixed>|null  $args
     */
    private function log(
        Workspace $workspace,
        User $user,
        string $question,
        ?string $intent,
        ?array $args,
        bool $success,
        ?string $error,
    ): void {
        AssistantQueryLog::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'raw_question' => mb_substr($question, 0, 2000),
            'intent' => $intent,
            'args' => $args,
            'success' => $success,
            'error_message' => $error ? mb_substr($error, 0, 1000) : null,
        ]);
    }
}
