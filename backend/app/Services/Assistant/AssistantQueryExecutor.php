<?php

namespace App\Services\Assistant;

use App\Exceptions\AssistantTranslationException;
use App\Jobs\ProcessAssistantExport;
use App\Models\AssistantExport;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\EmailEngagementEvent;
use App\Models\Segment;
use App\Models\User;
use App\Models\Workspace;
use App\Services\CampaignEngagementService;
use App\Services\ContactTaggingService;
use App\Support\AssistantCampaignContext;
use App\Support\AssistantHowToGuides;
use App\Support\AssistantIntents;
use App\Support\AssistantPendingAction;
use App\Support\AssistantReportContext;
use App\Support\AssistantWorkspaceResolver;
use App\Support\CampaignAudience;
use App\Support\ContactFieldExtractor;
use App\Support\Demo;
use App\Support\DemoUsage;
use App\Support\Permissions;
use App\Support\PlanLimits;
use App\Support\SegmentRuleEvaluator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Stripe\StripeClient;

class AssistantQueryExecutor
{
    public function __construct(
        private CampaignEngagementService $engagement,
        private ContactTaggingService $tagging,
    ) {}

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function execute(string $intent, array $args, Workspace $workspace, User $user): array
    {
        return match ($intent) {
            AssistantIntents::GET_CAMPAIGN_ENGAGEMENT => $this->getCampaignEngagement($args, $workspace, $user),
            AssistantIntents::GET_NON_OPENERS => $this->getNonOpeners($args, $workspace, $user),
            AssistantIntents::CREATE_SEGMENT => $this->createSegment($args, $workspace, $user),
            AssistantIntents::CREATE_SEGMENT_NON_OPENERS => $this->createSegment(
                array_merge($args, [
                    'audience' => $args['audience'] ?? 'non_openers',
                    'use_last_audience' => $args['use_last_audience'] ?? $args['use_last_non_openers'] ?? false,
                ]),
                $workspace,
                $user,
            ),
            AssistantIntents::GET_TOP_OPENERS => $this->getTopOpeners($args, $workspace, $user),
            AssistantIntents::GET_TOP_LINKS => $this->getTopLinks($args, $workspace, $user),
            AssistantIntents::LIST_CAMPAIGNS => $this->listCampaigns($args, $workspace, $user),
            AssistantIntents::COMPARE_CAMPAIGNS => $this->compareCampaigns($args, $workspace, $user),
            AssistantIntents::EXPORT_SEGMENT_ENGAGEMENT => $this->exportSegmentEngagement($args, $workspace, $user),
            AssistantIntents::EXPORT_CAMPAIGN_RECIPIENTS => $this->exportCampaignRecipients($args, $workspace, $user),
            AssistantIntents::CREATE_CONTACT => $this->createContact($args, $workspace, $user),
            AssistantIntents::CREATE_TAG => $this->createTag($args, $workspace, $user),
            AssistantIntents::ATTACH_CONTACT_TAG => $this->attachContactTag($args, $workspace, $user),
            AssistantIntents::GET_BILLING_PLAN => $this->getBillingPlan($user),
            AssistantIntents::GET_NEXT_PAYMENT => $this->getNextPayment($user),
            AssistantIntents::GUIDE_HOWTO => $this->guideHowto($args, $workspace),
            AssistantIntents::EXPLAIN_WORKSPACE => $this->explainWorkspace($workspace),
            AssistantIntents::LIST_WORKSPACES => $this->listWorkspaces($workspace, $user),
            AssistantIntents::ASSISTANT_HELP => $this->assistantHelp($workspace),
            AssistantIntents::ASSISTANT_REPLY => $this->assistantReply($args),
            default => throw new AssistantTranslationException(
                'Unknown intent.',
                'Supported: reports, billing, how-to guides, create contact/tag, or tag a contact.',
            ),
        };
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function assistantReply(array $args): array
    {
        $message = trim((string) ($args['message'] ?? ''));
        if ($message === '') {
            $message = 'How can I help with your campaigns, segments, contacts, or billing?';
        }

        return [
            'type' => 'reply',
            'answer' => $message,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function assistantHelp(Workspace $workspace): array
    {
        $name = trim((string) ($workspace->name ?? ''));
        $label = $name !== '' ? "“{$name}”" : 'this workspace';

        return [
            'type' => 'help',
            'answer' => "Hi — I’m your workspace assistant for {$label}.\n\n"
                ."I can help with:\n"
                ."• Reports — open/click rates, non-openers, top openers, top links\n"
                ."• Segments — create audiences (openers, clickers, last N days, tags, …)\n"
                ."• Contacts & tags — add a contact, create a tag, attach a tag\n"
                ."• Billing — current plan and next payment\n"
                ."• How-tos — step-by-step guides (campaigns, imports, email setup, …)\n"
                ."• Workspaces — list yours or explain which one this chat uses\n\n"
                .'Try: “Who didn’t open my last campaign?”, “Create a clickers segment for the last campaign”, or “What is my current plan?”.',
            'links' => [
                ['label' => 'Open Contacts', 'path' => '/workspaces/'.$workspace->id.'/contacts'],
                ['label' => 'Open Campaigns', 'path' => '/workspaces/'.$workspace->id.'/campaigns'],
                ['label' => 'Open Segments', 'path' => '/workspaces/'.$workspace->id.'/segments'],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function listWorkspaces(Workspace $current, User $user): array
    {
        if (Demo::isDemoUser($user)) {
            $demo = Demo::demoWorkspace() ?? $current;
            $name = trim((string) ($demo->name ?? '')) !== '' ? $demo->name : ('#'.$demo->id);

            return [
                'type' => 'workspaces',
                'answer' => "Demo mode uses a single sandbox workspace: {$name} (current).\n\n"
                    .'Switching workspaces isn’t available in the demo.',
                'workspaces' => [[
                    'id' => $demo->id,
                    'name' => $demo->name,
                    'slug' => $demo->slug,
                    'is_current' => true,
                ]],
                'links' => [
                    ['label' => $name.' (current)', 'path' => '/workspaces/'.$demo->id.'/contacts'],
                ],
            ];
        }

        $workspaces = $user->workspaces()
            ->orderBy('name')
            ->get(['workspaces.id', 'workspaces.name', 'workspaces.slug']);

        if ($workspaces->isEmpty()) {
            return [
                'type' => 'workspaces',
                'answer' => 'You don’t belong to any workspaces yet.',
                'workspaces' => [],
                'links' => [],
            ];
        }

        $lines = ['Your workspaces:'];
        $items = [];
        $links = [];
        foreach ($workspaces as $ws) {
            $name = trim((string) $ws->name) !== '' ? $ws->name : ('#'.$ws->id);
            $currentMark = (int) $ws->id === (int) $current->id ? ' (current)' : '';
            $lines[] = '• '.$name.$currentMark;
            $items[] = [
                'id' => $ws->id,
                'name' => $ws->name,
                'slug' => $ws->slug,
                'is_current' => (int) $ws->id === (int) $current->id,
            ];
            $links[] = [
                'label' => $name.$currentMark,
                'path' => '/workspaces/'.$ws->id.'/contacts',
            ];
        }

        $lines[] = '';
        $lines[] = 'This chat acts in “'.($current->name ?: ('#'.$current->id)).'”. Open another workspace in the sidebar (or tap a link) to switch.';

        return [
            'type' => 'workspaces',
            'answer' => implode("\n", $lines),
            'workspaces' => $items,
            'links' => $links,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function explainWorkspace(Workspace $workspace): array
    {
        $name = trim((string) ($workspace->name ?? ''));
        $label = $name !== '' ? "“{$name}”" : '#'.$workspace->id;
        $path = '/workspaces/'.$workspace->id.'/contacts';

        return [
            'type' => 'workspace',
            'answer' => "This chat always uses the workspace you’re currently viewing: {$label}. "
                ."I don’t ask which workspace because contacts, tags, campaigns, and reports here all apply to that one. "
                .'Ask “What workspaces do I have?” to see all of yours, or switch in the sidebar to act in another.',
            'workspace' => [
                'id' => $workspace->id,
                'name' => $workspace->name,
            ],
            'links' => [
                ['label' => 'Open this workspace', 'path' => $path],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function getBillingPlan(User $user): array
    {
        $snap = $this->billingSnapshot($user);
        $plan = $snap['plan'];
        if (! $plan) {
            return [
                'type' => 'billing',
                'answer' => 'No subscription plan is assigned to this account yet. Open Billing → Plans to choose one.',
                'billing' => $snap,
                'links' => [
                    ['label' => 'Plans', 'path' => '/billing/plans'],
                ],
            ];
        }

        $interval = $snap['billing_interval'] === 'year' ? 'year' : 'month';
        $priceCents = (int) $plan->priceCentsForInterval($interval);
        $currency = strtoupper((string) ($plan->currency ?? 'usd'));
        $priceLabel = $this->formatMoney($priceCents, $currency)
            .($interval === 'year' ? ' / year' : ' / month');

        $lines = [
            "You're on the {$plan->name} plan ({$priceLabel}).",
            'Status: '.($snap['subscription_status'] ?: 'unknown').'.',
        ];

        $limits = [];
        if ($plan->contacts_limit !== null) {
            $limits[] = number_format((int) $plan->contacts_limit).' contacts';
        }
        if ($plan->emails_per_month_limit !== null) {
            $limits[] = number_format((int) $plan->emails_per_month_limit).' emails/month';
        }
        if ($plan->workspaces_limit !== null) {
            $limits[] = number_format((int) $plan->workspaces_limit).' workspaces';
        }
        if ($limits !== []) {
            $lines[] = 'Limits: '.implode(', ', $limits).'.';
        }

        $usage = $snap['usage'] ?? null;
        if (is_array($usage)) {
            $uBits = [];
            if (isset($usage['contacts']['used'], $usage['contacts']['limit'])) {
                $uBits[] = number_format((int) $usage['contacts']['used']).' / '
                    .number_format((int) $usage['contacts']['limit']).' contacts';
            }
            if (isset($usage['emails_this_month']['used'], $usage['emails_this_month']['limit'])) {
                $uBits[] = number_format((int) $usage['emails_this_month']['used']).' / '
                    .number_format((int) $usage['emails_this_month']['limit']).' emails this month';
            }
            if ($uBits !== []) {
                $lines[] = 'Usage: '.implode('; ', $uBits).'.';
            }
        }

        $features = is_array($plan->features ?? null) ? array_values(array_filter($plan->features)) : [];
        if ($features !== []) {
            $lines[] = 'Features: '.implode(', ', array_slice($features, 0, 12))
                .(count($features) > 12 ? '…' : '').'.';
        }

        if (! empty($snap['canceled_at'])) {
            $end = $snap['current_period_end']
                ? Carbon::parse($snap['current_period_end'])->toDayDateTimeString()
                : 'the end of the current period';
            $lines[] = "Cancellation requested — access continues until {$end}.";
        } elseif (! empty($snap['next_plan'])) {
            $nextName = is_object($snap['next_plan']) ? ($snap['next_plan']->name ?? 'another plan') : 'another plan';
            $when = $snap['current_period_end']
                ? Carbon::parse($snap['current_period_end'])->toDayDateTimeString()
                : 'the next renewal';
            $lines[] = "Scheduled change to {$nextName} on {$when}.";
        } elseif (! empty($snap['current_period_end']) && (int) $priceCents > 0) {
            $lines[] = 'Next renewal: '.Carbon::parse($snap['current_period_end'])->toDayDateTimeString().'.';
        }

        if (! empty($snap['available_credit'])) {
            $lines[] = 'Available credit: '.$this->formatMoney((int) $snap['available_credit'], $currency).'.';
        }

        $lines[] = 'Manage this under Billing → Subscription.';

        return [
            'type' => 'billing',
            'answer' => implode("\n", $lines),
            'billing' => [
                'plan_name' => $plan->name,
                'plan_slug' => $plan->slug,
                'price_cents' => $priceCents,
                'currency' => $currency,
                'billing_interval' => $interval,
                'subscription_status' => $snap['subscription_status'],
                'current_period_end' => $snap['current_period_end'],
                'canceled_at' => $snap['canceled_at'],
                'available_credit' => $snap['available_credit'],
                'usage' => $usage,
            ],
            'links' => [
                ['label' => 'Subscription', 'path' => '/billing/subscription'],
                ['label' => 'Plans', 'path' => '/billing/plans'],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function getNextPayment(User $user): array
    {
        $snap = $this->billingSnapshot($user);
        $plan = $snap['plan'];
        $interval = ($snap['billing_interval'] ?? 'month') === 'year' ? 'year' : 'month';
        $currency = strtoupper((string) ($plan?->currency ?? 'usd'));

        if (! empty($snap['canceled_at'])) {
            $end = $snap['current_period_end']
                ? Carbon::parse($snap['current_period_end'])->toDayDateTimeString()
                : 'the end of the current period';

            return [
                'type' => 'billing',
                'answer' => "Your subscription is set to cancel, so there is no upcoming renewal charge. Access continues until {$end}.",
                'billing' => [
                    'next_payment_at' => null,
                    'amount_cents' => 0,
                    'currency' => $currency,
                    'canceled_at' => $snap['canceled_at'],
                    'current_period_end' => $snap['current_period_end'],
                ],
                'links' => [
                    ['label' => 'Subscription', 'path' => '/billing/subscription'],
                ],
            ];
        }

        if (! $plan || (int) $plan->priceCentsForInterval($interval) === 0) {
            return [
                'type' => 'billing',
                'answer' => $plan
                    ? "You're on the free {$plan->name} plan — there is no upcoming subscription payment."
                    : 'No paid plan is active, so there is no upcoming subscription payment.',
                'billing' => [
                    'next_payment_at' => null,
                    'amount_cents' => 0,
                    'currency' => $currency,
                    'plan_name' => $plan?->name,
                ],
                'links' => [
                    ['label' => 'Plans', 'path' => '/billing/plans'],
                ],
            ];
        }

        $listPrice = (int) $plan->priceCentsForInterval($interval);
        $amountDue = $snap['preview_amount_due'] ?? $listPrice;
        $when = $snap['current_period_end']
            ? Carbon::parse($snap['current_period_end'])->toDayDateTimeString()
            : null;

        $lines = [];
        if ($when) {
            $lines[] = "Next payment: {$when}.";
        } else {
            $lines[] = 'Next payment date is not available yet (no renewal date on file).';
        }
        $lines[] = 'Amount: '.$this->formatMoney((int) $amountDue, $currency)
            .($interval === 'year' ? ' (annual)' : ' (monthly)')
            .' for '.$plan->name.'.';

        if ($snap['preview_amount_due'] !== null && (int) $snap['preview_amount_due'] !== $listPrice) {
            $lines[] = 'List price is '.$this->formatMoney($listPrice, $currency)
                .'; the amount above includes credits/proration from Stripe.';
        } elseif (! empty($snap['available_credit'])) {
            $lines[] = 'You have '.$this->formatMoney((int) $snap['available_credit'], $currency)
                .' credit that may reduce the charge.';
        }

        if (! empty($snap['next_plan'])) {
            $nextName = is_object($snap['next_plan']) ? ($snap['next_plan']->name ?? 'another plan') : 'another plan';
            $lines[] = "Note: a plan change to {$nextName} is scheduled at that renewal.";
        }

        return [
            'type' => 'billing',
            'answer' => implode("\n", $lines),
            'billing' => [
                'plan_name' => $plan->name,
                'next_payment_at' => $snap['current_period_end'],
                'amount_cents' => (int) $amountDue,
                'list_price_cents' => $listPrice,
                'currency' => $currency,
                'billing_interval' => $interval,
                'available_credit' => $snap['available_credit'],
            ],
            'links' => [
                ['label' => 'Subscription', 'path' => '/billing/subscription'],
                ['label' => 'Billing history', 'path' => '/billing/history'],
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function guideHowto(array $args, Workspace $workspace): array
    {
        $topic = (string) ($args['topic'] ?? 'create_campaign');
        $guide = AssistantHowToGuides::for($topic, $workspace->id);

        return [
            'type' => 'howto',
            'answer' => $guide['title']."\n".$guide['summary'],
            'howto' => $guide,
            'links' => $guide['links'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function billingSnapshot(User $user): array
    {
        if (Demo::isDemoUser($user)) {
            $demo = DemoUsage::billingStatus();

            return [
                'plan' => $demo['plan'] ?? null,
                'billing_interval' => $demo['billing_interval'] ?? 'month',
                'next_plan' => $demo['next_plan'] ?? null,
                'subscription_status' => $demo['subscription_status'] ?? null,
                'current_period_end' => $demo['current_period_end'] ?? null,
                'canceled_at' => $demo['canceled_at'] ?? null,
                'available_credit' => $demo['available_credit'] ?? null,
                'usage' => $demo['usage'] ?? null,
                'preview_amount_due' => null,
            ];
        }

        $user = $user->fresh()->load(['plan', 'nextPlan']);
        $availableCredit = null;
        $previewAmountDue = null;

        if ($user->stripe_customer_id && config('services.stripe.secret')) {
            try {
                $stripe = new StripeClient(config('services.stripe.secret'));
                if ($user->stripe_subscription_id) {
                    $preview = $stripe->invoices->createPreview([
                        'customer' => $user->stripe_customer_id,
                        'subscription' => $user->stripe_subscription_id,
                    ]);
                    if (isset($preview->amount_due)) {
                        $previewAmountDue = (int) $preview->amount_due;
                    }
                    if (isset($preview->ending_balance) && $preview->ending_balance < 0) {
                        $availableCredit = abs((int) $preview->ending_balance);
                    }
                }
                if ($availableCredit === null) {
                    $customer = $stripe->customers->retrieve($user->stripe_customer_id, []);
                    $balance = (int) ($customer->balance ?? 0);
                    if ($balance < 0) {
                        $availableCredit = abs($balance);
                    }
                }
            } catch (\Throwable $e) {
                // Fall back to plan list price
            }
        }

        return [
            'plan' => $user->plan,
            'billing_interval' => $user->billing_interval ?: 'month',
            'next_plan' => $user->nextPlan,
            'subscription_status' => $user->subscription_status,
            'current_period_end' => $user->current_period_end,
            'canceled_at' => $user->canceled_at,
            'available_credit' => $availableCredit,
            'usage' => PlanLimits::usage($user),
            'preview_amount_due' => $previewAmountDue,
        ];
    }

    private function formatMoney(int $cents, string $currency): string
    {
        $amount = number_format(abs($cents) / 100, 2);
        $code = strtoupper($currency ?: 'USD');
        $sign = $cents < 0 ? '-' : '';

        return "{$sign}{$code} {$amount}";
    }

    /**
     * Continue or start creating a contact; ask for missing required fields / workspace.
     *
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function createContact(array $args, Workspace $workspace, User $user): array
    {
        $raw = (string) ($args['_raw'] ?? '');
        $fromText = AssistantWorkspaceResolver::extractFromText($raw);

        // Keep pending target / explicit reply name; ignore model-invented workspace_id/name
        // (Gemini often fills the current workspace from chat context).
        $pendingTargetId = ! empty($args['target_workspace_id']) ? (int) $args['target_workspace_id'] : null;
        $explicitName = isset($args['workspace_name']) && is_string($args['workspace_name'])
            ? trim($args['workspace_name'])
            : '';

        unset(
            $args['workspace_id'],
            $args['workspace_name'],
            $args['use_current_workspace'],
            $args['target_workspace_id'],
        );

        $draft = $this->normalizeContactDraft(array_merge($args, $fromText));
        if ($pendingTargetId) {
            $draft['target_workspace_id'] = $pendingTargetId;
        } elseif ($fromText === [] && $explicitName !== '') {
            // Bare reply while awaiting workspace (e.g. "Marketing" / "this")
            $draft['workspace_name'] = $explicitName;
        }

        $missing = $this->missingContactFields($draft);

        if ($missing !== []) {
            return $this->pendingCreateContact($draft, $missing, $workspace, $user);
        }

        return $this->finishCreateContactWithWorkspace($draft, $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  array<string, mixed>  $incoming
     * @return array<string, mixed>
     */
    public function continueCreateContact(array $draft, array $incoming, Workspace $workspace, User $user, ?string $awaiting = null): array
    {
        $fromText = AssistantWorkspaceResolver::extractFromText((string) ($incoming['_raw'] ?? ''));
        $merged = $this->normalizeContactDraft(array_merge($draft, $fromText, $incoming));

        // If we're waiting for a specific field and the message is a bare value, apply it.
        if ($awaiting && empty($incoming[$awaiting]) && empty($fromText)) {
            $bare = trim((string) ($incoming['_raw'] ?? ''));
            if ($bare !== '' && ! str_contains($bare, "\n")) {
                if ($awaiting === 'email' && filter_var($bare, FILTER_VALIDATE_EMAIL)) {
                    $merged['email'] = strtolower($bare);
                } elseif ($awaiting === 'first_name') {
                    $merged['first_name'] = $bare;
                } elseif ($awaiting === 'last_name') {
                    $merged['last_name'] = $bare;
                } elseif ($awaiting === 'phone') {
                    $merged['phone'] = $bare;
                } elseif ($awaiting === 'workspace') {
                    $merged['workspace_name'] = $bare;
                }
            }
        }

        return $this->createContact(array_merge($merged, ['_raw' => $incoming['_raw'] ?? '']), $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return array<string, mixed>
     */
    private function finishCreateContactWithWorkspace(array $draft, Workspace $chatWorkspace, User $user): array
    {
        $resolution = AssistantWorkspaceResolver::resolve($user, $chatWorkspace, $draft);

        if ($resolution['status'] === 'empty') {
            throw new AssistantTranslationException(
                'You don’t belong to any workspaces, so I can’t create a contact.',
            );
        }

        if ($resolution['status'] === 'needs_choice') {
            return $this->askForWorkspaceChoice($draft, $resolution['available'] ?? [], $chatWorkspace, $user);
        }

        if ($resolution['status'] === 'not_found') {
            $query = (string) ($resolution['query'] ?? '');
            unset($draft['workspace_name'], $draft['workspace_id'], $draft['target_workspace_id'], $draft['use_current_workspace']);

            return $this->askForWorkspaceChoice(
                $draft,
                $resolution['available'] ?? [],
                $chatWorkspace,
                $user,
                $query !== ''
                    ? "I couldn’t find a workspace matching “{$query}”. Which workspace should I use?"
                    : null,
            );
        }

        if ($resolution['status'] === 'ambiguous') {
            $matches = $resolution['matches'] ?? [];
            $names = array_map(static fn ($ws) => $ws->name ?: ('#'.$ws->id), $matches);
            unset($draft['workspace_name'], $draft['workspace_id'], $draft['target_workspace_id']);

            return $this->askForWorkspaceChoice(
                $draft,
                AssistantWorkspaceResolver::availableList(collect($matches), $chatWorkspace),
                $chatWorkspace,
                $user,
                'That matches more than one workspace ('.implode(', ', $names).'). Which one?',
            );
        }

        /** @var Workspace $target */
        $target = $resolution['workspace'];
        $this->assertCanWriteContacts($target, $user);
        if (! empty($draft['tag_name'])) {
            $this->assertCanWriteTags($target, $user);
        }

        $draft['target_workspace_id'] = $target->id;

        return $this->persistContact($draft, $target, $user, $chatWorkspace);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  list<string>  $missing
     * @return array<string, mixed>
     */
    private function pendingCreateContact(array $draft, array $missing, Workspace $workspace, User $user): array
    {
        AssistantPendingAction::put($workspace, $user, [
            'type' => 'create_contact',
            'draft' => $draft,
            'awaiting' => $missing[0],
        ]);

        return [
            'type' => 'needs_info',
            'pending' => [
                'type' => 'create_contact',
                'draft' => $draft,
                'missing' => $missing,
                'awaiting' => $missing[0],
            ],
            'answer' => $this->askForMissingContactFields($draft, $missing),
        ];
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  list<array{id: int|string, name: string, slug?: ?string, is_current?: bool}>  $available
     * @return array<string, mixed>
     */
    private function askForWorkspaceChoice(
        array $draft,
        array $available,
        Workspace $chatWorkspace,
        User $user,
        ?string $preamble = null,
    ): array {
        AssistantPendingAction::put($chatWorkspace, $user, [
            'type' => 'create_contact',
            'draft' => $draft,
            'awaiting' => 'workspace',
        ]);

        $lines = [];
        if ($preamble) {
            $lines[] = $preamble;
        } else {
            $lines[] = 'Which workspace should I create this contact in?';
        }
        foreach ($available as $ws) {
            $mark = ! empty($ws['is_current']) ? ' (current)' : '';
            $lines[] = '• '.($ws['name'] ?? ('#'.$ws['id'])).$mark;
        }
        $lines[] = 'Reply with the workspace name, or “this” / “current” for the one you’re viewing.';

        return [
            'type' => 'needs_info',
            'pending' => [
                'type' => 'create_contact',
                'draft' => $draft,
                'missing' => ['workspace'],
                'awaiting' => 'workspace',
                'available_workspaces' => $available,
            ],
            'available_workspaces' => $available,
            'answer' => implode("\n", $lines),
        ];
    }

    private function assertCanWriteContacts(Workspace $workspace, User $user): void
    {
        if ($user->isSuperAdmin() || (int) $workspace->owner_id === (int) $user->id) {
            return;
        }

        $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
        if (! $member || ! in_array(Permissions::CONTACTS_WRITE, $member->effectivePermissions(), true)) {
            throw new AssistantTranslationException(
                'You do not have permission to create contacts in workspace “'
                    .($workspace->name ?: ('#'.$workspace->id)).'”.',
                null,
                403,
            );
        }
    }

    private function assertCanWriteTags(Workspace $workspace, User $user): void
    {
        if ($user->isSuperAdmin() || (int) $workspace->owner_id === (int) $user->id) {
            return;
        }

        $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
        if (! $member || ! in_array(Permissions::TAGS_WRITE, $member->effectivePermissions(), true)) {
            throw new AssistantTranslationException(
                'You do not have permission to create tags in that workspace.',
                null,
                403,
            );
        }
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function createTag(array $args, Workspace $workspace, User $user): array
    {
        $draft = $this->normalizeTagDraft($args);
        if (empty($draft['name'])) {
            AssistantPendingAction::put($workspace, $user, [
                'type' => 'create_tag',
                'draft' => $draft,
                'awaiting' => 'name',
            ]);

            return [
                'type' => 'needs_info',
                'pending' => [
                    'type' => 'create_tag',
                    'draft' => $draft,
                    'missing' => ['name'],
                ],
                'answer' => 'What should the new tag be called?',
            ];
        }

        return $this->persistTag($draft, $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  array<string, mixed>  $incoming
     * @return array<string, mixed>
     */
    public function continueCreateTag(array $draft, array $incoming, Workspace $workspace, User $user, ?string $awaiting = null): array
    {
        $merged = $this->normalizeTagDraft(array_merge($draft, $incoming));
        if ($awaiting === 'name' && empty($merged['name'])) {
            $bare = trim((string) ($incoming['_raw'] ?? ''));
            if ($bare !== '' && ! str_contains($bare, "\n") && ! str_contains($bare, '@')) {
                $merged['name'] = $bare;
            }
        }

        return $this->createTag($merged, $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    public function attachContactTag(array $args, Workspace $workspace, User $user): array
    {
        $draft = $this->normalizeAttachDraft($args);
        $missing = $this->missingAttachFields($draft);

        if ($missing !== []) {
            AssistantPendingAction::put($workspace, $user, [
                'type' => 'attach_contact_tag',
                'draft' => $draft,
                'awaiting' => $missing[0],
            ]);

            return [
                'type' => 'needs_info',
                'pending' => [
                    'type' => 'attach_contact_tag',
                    'draft' => $draft,
                    'missing' => $missing,
                ],
                'answer' => $this->askForMissingAttachFields($draft, $missing),
            ];
        }

        return $this->persistAttach($draft, $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  array<string, mixed>  $incoming
     * @return array<string, mixed>
     */
    public function continueAttachContactTag(array $draft, array $incoming, Workspace $workspace, User $user, ?string $awaiting = null): array
    {
        $merged = $this->normalizeAttachDraft(array_merge($draft, $incoming));
        $bare = trim((string) ($incoming['_raw'] ?? ''));

        if ($awaiting && $bare !== '' && ! str_contains($bare, "\n")) {
            if ($awaiting === 'email' && empty($merged['email']) && filter_var($bare, FILTER_VALIDATE_EMAIL)) {
                $merged['email'] = strtolower($bare);
            } elseif ($awaiting === 'tag_name' && empty($merged['tag_name']) && ! str_contains($bare, '@')) {
                $merged['tag_name'] = $bare;
            } elseif ($awaiting === 'create_tag_if_missing') {
                $lower = mb_strtolower($bare);
                if (in_array($lower, ['yes', 'y', 'create', 'create it', 'ok', 'sure'], true)) {
                    $merged['create_tag_if_missing'] = true;
                } elseif (in_array($lower, ['no', 'n', 'cancel'], true)) {
                    AssistantPendingAction::clear($workspace, $user);
                    throw new AssistantTranslationException(
                        'Okay — I won’t create that tag.',
                        'Create the tag first, or give me an existing tag name.',
                    );
                }
            }
        }

        return $this->attachContactTag($merged, $workspace, $user);
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return array<string, mixed>
     */
    private function persistContact(array $draft, Workspace $workspace, User $user, ?Workspace $pendingScope = null): array
    {
        $pendingScope ??= $workspace;
        $owner = $workspace->owner;
        if ($owner) {
            $limits = PlanLimits::for($owner);
            $used = PlanLimits::contactsUsed($owner);
            if ($limits['contacts_limit'] !== null && $used >= $limits['contacts_limit']) {
                AssistantPendingAction::clear($pendingScope, $user);
                throw new AssistantTranslationException(
                    "You've reached the {$limits['contacts_limit']} contact limit on your {$limits['plan_name']} plan.",
                    'Upgrade your plan to add more contacts.',
                    402,
                );
            }
        }

        $validator = Validator::make($draft, [
            'email' => [
                'required',
                'email',
                Rule::unique('contacts')->where('workspace_id', $workspace->id),
            ],
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'notes' => 'nullable|string|max:1000',
        ]);

        if ($validator->fails()) {
            $errors = $validator->errors();
            if ($errors->has('email') && str_contains(strtolower($errors->first('email')), 'taken')) {
                AssistantPendingAction::clear($pendingScope, $user);
                throw new AssistantTranslationException(
                    'A contact with that email already exists in that workspace.',
                    'Try a different email, or open Contacts to edit the existing one.',
                );
            }

            $missing = $this->missingContactFields($draft);
            AssistantPendingAction::put($pendingScope, $user, [
                'type' => 'create_contact',
                'draft' => $draft,
                'awaiting' => $missing[0] ?? 'email',
            ]);

            return [
                'type' => 'needs_info',
                'pending' => [
                    'type' => 'create_contact',
                    'draft' => $draft,
                    'missing' => $missing !== [] ? $missing : ['email'],
                    'awaiting' => $missing[0] ?? 'email',
                ],
                'answer' => $errors->first() ?: $this->askForMissingContactFields($draft, ['email']),
            ];
        }

        $contact = $workspace->contacts()->create([
            'email' => $draft['email'],
            'first_name' => $draft['first_name'] ?? null,
            'last_name' => $draft['last_name'] ?? null,
            'phone' => $draft['phone'] ?? null,
            'notes' => $draft['notes'] ?? null,
            'subscribed_at' => now(),
            'is_active' => true,
        ]);

        $tagNote = '';
        if (! empty($draft['tag_name'])) {
            $tag = $this->findOrCreateTag($workspace, (string) $draft['tag_name'], true);
            $this->tagging->attach($contact, [(int) $tag->id]);
            $tagNote = " Tagged with “{$tag->name}”.";
        }

        AssistantPendingAction::clear($pendingScope, $user);

        $name = trim(($contact->first_name ?? '').' '.($contact->last_name ?? ''));

        return [
            'type' => 'contact_created',
            'contact' => [
                'id' => $contact->id,
                'email' => $contact->email,
                'first_name' => $contact->first_name,
                'last_name' => $contact->last_name,
                'phone' => $contact->phone,
                'workspace_id' => $workspace->id,
            ],
            'pending' => null,
            'answer' => sprintf(
                'Created contact%s (%s) in workspace “%s”.%s',
                $name !== '' ? " {$name}" : '',
                $contact->email,
                $workspace->name ?: ('#'.$workspace->id),
                $tagNote,
            ),
            'links' => [
                ['label' => 'Workspaces', 'path' => '/workspaces'],
                ['label' => 'Contacts', 'path' => '/workspaces/'.$workspace->id.'/contacts'],
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return array<string, mixed>
     */
    private function persistTag(array $draft, Workspace $workspace, User $user): array
    {
        $name = trim((string) $draft['name']);
        $existing = $workspace->contactTags()
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->first();

        if ($existing) {
            AssistantPendingAction::clear($workspace, $user);
            throw new AssistantTranslationException(
                "A tag named “{$existing->name}” already exists.",
                'Use a different name, or attach contacts to this tag instead.',
            );
        }

        $color = $draft['color'] ?? '#6366f1';
        if (! is_string($color) || ! preg_match('/^#[a-fA-F0-9]{6}$/', $color)) {
            $color = '#6366f1';
        }

        $tag = $workspace->contactTags()->create([
            'name' => $name,
            'color' => $color,
            'description' => $draft['description'] ?? null,
        ]);

        AssistantPendingAction::clear($workspace, $user);

        return [
            'type' => 'tag_created',
            'tag' => [
                'id' => $tag->id,
                'name' => $tag->name,
                'color' => $tag->color,
            ],
            'pending' => null,
            'answer' => sprintf(
                'Created tag “%s” in workspace “%s”.',
                $tag->name,
                $workspace->name ?: ('#'.$workspace->id),
            ),
        ];
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return array<string, mixed>
     */
    private function persistAttach(array $draft, Workspace $workspace, User $user): array
    {
        $contact = null;
        if (! empty($draft['contact_id'])) {
            $contact = Contact::query()
                ->where('workspace_id', $workspace->id)
                ->where('id', (int) $draft['contact_id'])
                ->first();
        }
        if (! $contact && ! empty($draft['email'])) {
            $contact = Contact::query()
                ->where('workspace_id', $workspace->id)
                ->whereRaw('LOWER(email) = ?', [mb_strtolower((string) $draft['email'])])
                ->first();
        }
        if (! $contact) {
            AssistantPendingAction::put($workspace, $user, [
                'type' => 'attach_contact_tag',
                'draft' => $draft,
                'awaiting' => 'email',
            ]);

            return [
                'type' => 'needs_info',
                'pending' => [
                    'type' => 'attach_contact_tag',
                    'draft' => $draft,
                    'missing' => ['email'],
                ],
                'answer' => 'I couldn’t find that contact. What’s their email address?',
            ];
        }

        $tag = null;
        if (! empty($draft['tag_id'])) {
            $tag = ContactTag::query()
                ->where('workspace_id', $workspace->id)
                ->where('id', (int) $draft['tag_id'])
                ->first();
        }
        if (! $tag && ! empty($draft['tag_name'])) {
            $tag = $workspace->contactTags()
                ->whereRaw('LOWER(name) = ?', [mb_strtolower((string) $draft['tag_name'])])
                ->first();
        }

        if (! $tag) {
            $create = ! empty($draft['create_tag_if_missing']);
            if (! $create && ! empty($draft['tag_name'])) {
                AssistantPendingAction::put($workspace, $user, [
                    'type' => 'attach_contact_tag',
                    'draft' => array_merge($draft, [
                        'email' => $contact->email,
                        'contact_id' => $contact->id,
                    ]),
                    'awaiting' => 'create_tag_if_missing',
                ]);

                return [
                    'type' => 'needs_info',
                    'pending' => [
                        'type' => 'attach_contact_tag',
                        'draft' => $draft,
                        'missing' => ['create_tag_if_missing'],
                    ],
                    'answer' => "I couldn’t find a tag named “{$draft['tag_name']}”. Create it? (yes/no)",
                ];
            }

            if ($create && ! empty($draft['tag_name'])) {
                $tag = $this->findOrCreateTag($workspace, (string) $draft['tag_name'], true);
            } else {
                AssistantPendingAction::put($workspace, $user, [
                    'type' => 'attach_contact_tag',
                    'draft' => array_merge($draft, [
                        'email' => $contact->email,
                        'contact_id' => $contact->id,
                    ]),
                    'awaiting' => 'tag_name',
                ]);

                return [
                    'type' => 'needs_info',
                    'pending' => [
                        'type' => 'attach_contact_tag',
                        'draft' => $draft,
                        'missing' => ['tag_name'],
                    ],
                    'answer' => 'Which tag should I attach this contact to?',
                ];
            }
        }

        $this->tagging->attach($contact, [(int) $tag->id]);
        AssistantPendingAction::clear($workspace, $user);

        return [
            'type' => 'contact_tagged',
            'contact' => [
                'id' => $contact->id,
                'email' => $contact->email,
            ],
            'tag' => [
                'id' => $tag->id,
                'name' => $tag->name,
            ],
            'pending' => null,
            'answer' => sprintf(
                'Tagged %s with “%s” in workspace “%s”.',
                $contact->email,
                $tag->name,
                $workspace->name ?: ('#'.$workspace->id),
            ),
        ];
    }

    private function findOrCreateTag(Workspace $workspace, string $name, bool $createIfMissing): ContactTag
    {
        $name = trim($name);
        $tag = $workspace->contactTags()
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->first();

        if ($tag) {
            return $tag;
        }

        if (! $createIfMissing) {
            throw new AssistantTranslationException("Tag “{$name}” was not found.");
        }

        return $workspace->contactTags()->create([
            'name' => $name,
            'color' => '#6366f1',
        ]);
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function normalizeContactDraft(array $args): array
    {
        $fromText = ContactFieldExtractor::fromText((string) ($args['_raw'] ?? ''));
        $merged = array_merge($fromText, $args);
        unset($merged['_raw']);

        $draft = [];
        foreach (['email', 'first_name', 'last_name', 'phone', 'notes', 'tag_name', 'workspace_name'] as $key) {
            if (! array_key_exists($key, $merged) || $merged[$key] === null || $merged[$key] === '') {
                continue;
            }
            $value = is_string($merged[$key]) ? trim($merged[$key]) : $merged[$key];
            if ($key === 'email' && is_string($value)) {
                $value = strtolower($value);
            }
            $draft[$key] = $value;
        }
        foreach (['workspace_id', 'target_workspace_id'] as $key) {
            if (! empty($merged[$key])) {
                $draft[$key] = (int) $merged[$key];
            }
        }
        if (! empty($merged['use_current_workspace'])) {
            $draft['use_current_workspace'] = true;
        }

        return $draft;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function normalizeTagDraft(array $args): array
    {
        $draft = [];
        foreach (['name', 'color', 'description'] as $key) {
            if (! empty($args[$key]) && is_string($args[$key])) {
                $draft[$key] = trim($args[$key]);
            }
        }
        if (empty($draft['name']) && ! empty($args['_raw'])) {
            $raw = trim((string) $args['_raw']);
            if ($raw !== '' && ! str_contains($raw, '@') && mb_strlen($raw) <= 255) {
                // only use raw as name when it looks like a short label, not a sentence
                if (! preg_match('/\b(create|add|new|tag|please|named|called)\b/i', $raw) || preg_match('/\btag\s+.+/i', $raw)) {
                    if (preg_match('/\btag\s+(?:named|called|:)?\s*[“"\']?([^”"\',.;\n]+)[”"\']?/i', $raw, $m)) {
                        $draft['name'] = trim($m[1]);
                    }
                }
            }
        }

        return $draft;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function normalizeAttachDraft(array $args): array
    {
        $fromText = ContactFieldExtractor::fromText((string) ($args['_raw'] ?? ''));
        $merged = array_merge($fromText, $args);
        unset($merged['_raw']);

        $draft = [];
        foreach (['email', 'tag_name'] as $key) {
            if (! empty($merged[$key]) && is_string($merged[$key])) {
                $draft[$key] = $key === 'email' ? strtolower(trim($merged[$key])) : trim($merged[$key]);
            }
        }
        foreach (['contact_id', 'tag_id'] as $key) {
            if (! empty($merged[$key])) {
                $draft[$key] = (int) $merged[$key];
            }
        }
        if (array_key_exists('create_tag_if_missing', $merged)) {
            $draft['create_tag_if_missing'] = (bool) $merged['create_tag_if_missing'];
        }

        return $draft;
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return list<string>
     */
    private function missingContactFields(array $draft): array
    {
        $missing = [];
        if (empty($draft['email']) || ! filter_var((string) $draft['email'], FILTER_VALIDATE_EMAIL)) {
            $missing[] = 'email';
        }

        return $missing;
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return list<string>
     */
    private function missingAttachFields(array $draft): array
    {
        $missing = [];
        if (empty($draft['contact_id']) && (empty($draft['email']) || ! filter_var((string) ($draft['email'] ?? ''), FILTER_VALIDATE_EMAIL))) {
            $missing[] = 'email';
        }
        if (empty($draft['tag_id']) && empty($draft['tag_name'])) {
            $missing[] = 'tag_name';
        }

        return $missing;
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  list<string>  $missing
     */
    private function askForMissingContactFields(array $draft, array $missing): string
    {
        $have = [];
        foreach (['email', 'first_name', 'last_name', 'phone'] as $key) {
            if (! empty($draft[$key])) {
                $have[] = str_replace('_', ' ', $key).': '.$draft[$key];
            }
        }

        $need = match ($missing[0] ?? 'email') {
            'email' => 'What email should I use for this contact?',
            'first_name' => 'What is their first name?',
            'last_name' => 'What is their last name?',
            'phone' => 'What phone number should I save?',
            default => 'I still need more details to create the contact.',
        };

        if ($have === []) {
            return "I can create a contact — {$need}";
        }

        return "Got it so far (".implode(', ', $have)."). {$need}";
    }

    /**
     * @param  array<string, mixed>  $draft
     * @param  list<string>  $missing
     */
    private function askForMissingAttachFields(array $draft, array $missing): string
    {
        return match ($missing[0] ?? 'email') {
            'email' => 'Which contact should I tag? Reply with their email.',
            'tag_name' => 'Which tag should I attach? Reply with the tag name.',
            default => 'I need the contact email and tag name to continue.',
        };
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function getTopOpeners(array $args, Workspace $workspace, User $user): array
    {
        $limit = (int) ($args['limit'] ?? 5);
        $limit = max(1, min(20, $limit));

        $scope = (string) ($args['scope'] ?? 'all_campaigns');
        $campaign = null;
        if ($scope === 'single_campaign'
            || ! empty($args['campaign_id'])
            || ! empty($args['campaign_name'])
            || ! empty($args['list_index'])
            || (! empty($args['use_latest']) && $scope === 'single_campaign')) {
            try {
                $campaign = $this->resolveCampaign($args, $workspace, $user);
                $scope = 'single_campaign';
            } catch (AssistantTranslationException $e) {
                if ($scope === 'single_campaign' && (
                    ! empty($args['campaign_id']) || ! empty($args['campaign_name'])
                    || ! empty($args['list_index']) || ! empty($args['use_latest'])
                )) {
                    throw $e;
                }
                $campaign = null;
                $scope = 'all_campaigns';
            }
        }

        $query = EmailEngagementEvent::query()
            ->where('workspace_id', $workspace->id)
            ->where('sendable_type', 'campaign')
            ->where('event_type', 'open');

        if ($campaign) {
            $query->where('sendable_id', $campaign->id);
        }

        $rows = $query
            ->selectRaw('LOWER(email) as email_key, MAX(email) as email, COUNT(DISTINCT sendable_id) as campaigns_opened, COUNT(*) as open_events')
            ->groupBy('email_key')
            ->orderByDesc($campaign ? 'open_events' : 'campaigns_opened')
            ->orderByDesc('open_events')
            ->limit($limit)
            ->get();

        if ($rows->isEmpty()) {
            return [
                'type' => 'top_openers',
                'answer' => $campaign
                    ? "No open events recorded for “{$campaign->name}” yet."
                    : 'No campaign open events recorded in this workspace yet.',
                'top_openers' => [],
            ];
        }

        $emails = $rows->pluck('email')->map(fn ($e) => strtolower((string) $e))->unique()->values()->all();
        $contacts = collect();
        if ($emails !== []) {
            $placeholders = implode(',', array_fill(0, count($emails), '?'));
            $contacts = Contact::query()
                ->where('workspace_id', $workspace->id)
                ->whereRaw("LOWER(email) IN ({$placeholders})", $emails)
                ->get(['id', 'email', 'first_name', 'last_name'])
                ->keyBy(fn ($c) => strtolower((string) $c->email));
        }

        $top = [];
        foreach ($rows as $row) {
            $key = strtolower((string) $row->email);
            $contact = $contacts->get($key);
            $name = $contact
                ? trim(($contact->first_name ?? '').' '.($contact->last_name ?? ''))
                : '';
            $top[] = [
                'email' => (string) $row->email,
                'name' => $name !== '' ? $name : null,
                'campaigns_opened' => (int) $row->campaigns_opened,
                'open_events' => (int) $row->open_events,
                'contact_id' => $contact?->id,
            ];
        }

        $best = $top[0];
        $bestLabel = $best['name'] ? "{$best['name']} ({$best['email']})" : $best['email'];

        if ($campaign) {
            $answer = "Top opener for “{$campaign->name}”: {$bestLabel} — {$best['open_events']} open event(s).";
        } else {
            $answer = "Most engaged by opens across campaigns: {$bestLabel} — opened {$best['campaigns_opened']} campaign(s), {$best['open_events']} open event(s).";
        }

        if (count($top) > 1) {
            $answer .= "\n\nOthers:";
            foreach (array_slice($top, 1) as $i => $row) {
                $label = $row['name'] ? "{$row['name']} ({$row['email']})" : $row['email'];
                if ($campaign) {
                    $answer .= "\n".($i + 2).". {$label} — {$row['open_events']} opens";
                } else {
                    $answer .= "\n".($i + 2).". {$label} — {$row['campaigns_opened']} campaigns, {$row['open_events']} opens";
                }
            }
        }

        return [
            'type' => 'top_openers',
            'answer' => $answer,
            'scope' => $scope,
            'campaign' => $campaign ? [
                'id' => $campaign->id,
                'name' => $campaign->name,
            ] : null,
            'top_openers' => $top,
            'sample_emails' => array_column($top, 'email'),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function getTopLinks(array $args, Workspace $workspace, User $user): array
    {
        $limit = max(1, min(20, (int) ($args['limit'] ?? 5)));
        $scope = (string) ($args['scope'] ?? 'all_campaigns');
        $campaign = null;

        if ($scope === 'single_campaign'
            || ! empty($args['campaign_id'])
            || ! empty($args['campaign_name'])
            || ! empty($args['list_index'])
            || (! empty($args['use_latest']) && $scope === 'single_campaign')) {
            try {
                $campaign = $this->resolveCampaign($args, $workspace, $user);
                $scope = 'single_campaign';
            } catch (AssistantTranslationException $e) {
                if ($scope === 'single_campaign' && (
                    ! empty($args['campaign_id']) || ! empty($args['campaign_name'])
                    || ! empty($args['list_index']) || ! empty($args['use_latest'])
                )) {
                    throw $e;
                }
                $campaign = null;
                $scope = 'all_campaigns';
            }
        }

        $query = EmailEngagementEvent::query()
            ->where('workspace_id', $workspace->id)
            ->where('sendable_type', 'campaign')
            ->where('event_type', 'click')
            ->whereNotNull('link_url')
            ->where('link_url', '!=', '');

        if ($campaign) {
            $query->where('sendable_id', $campaign->id);
        }

        $rows = $query
            ->selectRaw('link_url, COUNT(*) as clicks, COUNT(DISTINCT email) as unique_clicks, COUNT(DISTINCT sendable_id) as campaigns')
            ->groupBy('link_url')
            ->orderByDesc('unique_clicks')
            ->orderByDesc('clicks')
            ->limit($limit)
            ->get();

        if ($rows->isEmpty()) {
            return [
                'type' => 'top_links',
                'answer' => $campaign
                    ? "No link clicks recorded for “{$campaign->name}” yet."
                    : 'No link clicks recorded across your campaigns in this workspace yet.',
                'top_links' => [],
            ];
        }

        $top = [];
        foreach ($rows as $row) {
            $top[] = [
                'link_url' => (string) $row->link_url,
                'clicks' => (int) $row->clicks,
                'unique_clicks' => (int) $row->unique_clicks,
                'campaigns' => (int) $row->campaigns,
            ];
        }

        $best = $top[0];
        if ($campaign) {
            $answer = "Most clicked link in “{$campaign->name}”:\n{$best['link_url']}\n"
                ."{$best['unique_clicks']} unique click(s), {$best['clicks']} total click(s).";
        } else {
            $answer = "Most clicked link across your campaigns:\n{$best['link_url']}\n"
                ."{$best['unique_clicks']} unique click(s), {$best['clicks']} total click(s)"
                .($best['campaigns'] > 1 ? ", across {$best['campaigns']} campaigns" : '').'.';
        }

        if (count($top) > 1) {
            $answer .= "\n\nOther top links:";
            foreach (array_slice($top, 1) as $i => $row) {
                $answer .= "\n".($i + 2).". {$row['link_url']} — {$row['unique_clicks']} unique / {$row['clicks']} total";
            }
        }

        return [
            'type' => 'top_links',
            'answer' => $answer,
            'scope' => $scope,
            'campaign' => $campaign ? [
                'id' => $campaign->id,
                'name' => $campaign->name,
            ] : null,
            'top_links' => $top,
            'links' => array_map(static function (array $row) {
                $url = $row['link_url'];
                $label = mb_strlen($url) > 48 ? mb_substr($url, 0, 45).'…' : $url;

                return ['label' => $label, 'path' => $url];
            }, array_slice($top, 0, 5)),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function listCampaigns(array $args, Workspace $workspace, User $user): array
    {
        $limit = max(1, min(50, (int) ($args['limit'] ?? 5)));
        $sentOnly = ! empty($args['sent_only']);

        $query = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->orderByDesc('sent_at')
            ->orderByDesc('id');

        if ($sentOnly) {
            $query->where(function ($q) {
                $q->where('status', 'sent')
                    ->orWhere(function ($q2) {
                        $q2->where('status', 'sending')->where('sent_count', '>', 0);
                    });
            });
        }

        $campaigns = $query->limit($limit)->get(['id', 'name', 'status', 'sent_at', 'created_at']);

        if ($campaigns->isEmpty()) {
            return [
                'type' => 'campaigns',
                'answer' => $sentOnly
                    ? 'No sent campaigns in this workspace yet.'
                    : 'No campaigns in this workspace yet.',
                'campaigns' => [],
            ];
        }

        $lines = [$sentOnly
            ? "Your last {$campaigns->count()} sent campaign(s):"
            : "Your last {$campaigns->count()} campaign(s):"];

        $items = [];
        foreach ($campaigns as $i => $c) {
            $when = $c->sent_at
                ? Carbon::parse($c->sent_at)->toDayDateTimeString()
                : ($c->created_at ? Carbon::parse($c->created_at)->toDayDateTimeString() : null);
            $status = (string) ($c->status ?: 'unknown');
            $suffix = $when ? " — {$status}, {$when}" : " — {$status}";
            $lines[] = ($i + 1).'. '.$c->name.$suffix;
            $items[] = [
                'id' => $c->id,
                'name' => $c->name,
                'status' => $status,
                'sent_at' => $c->sent_at?->toIso8601String(),
            ];
        }

        AssistantCampaignContext::put($workspace, $user, $items);

        $lines[] = '';
        $lines[] = 'Tip: say “campaign number 1” to mean the first one in this list.';

        return [
            'type' => 'campaigns',
            'answer' => implode("\n", $lines),
            'campaigns' => $items,
            'links' => [
                ['label' => 'Open Campaigns', 'path' => '/workspaces/'.$workspace->id.'/campaigns'],
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function getCampaignEngagement(array $args, Workspace $workspace, User $user): array
    {
        $campaign = $this->resolveCampaign($args, $workspace, $user);
        $data = $this->engagement->engagement($campaign);

        return [
            'type' => 'campaign_engagement',
            'campaign' => [
                'id' => $campaign->id,
                'name' => $campaign->name,
                'sent_at' => $campaign->sent_at?->toIso8601String(),
            ],
            'summary' => $data['summary'],
            'answer' => $this->formatEngagementAnswer($campaign->name, $data['summary']),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function getNonOpeners(array $args, Workspace $workspace, User $user): array
    {
        $campaign = $this->resolveCampaign($args, $workspace, $user);

        if ($campaign->status !== 'sent' && ! ((int) $campaign->sent_count > 0)) {
            throw new AssistantTranslationException(
                'Only sent campaigns have non-openers.',
                'Pick a campaign that has already been sent.',
            );
        }

        $rules = SegmentRuleEvaluator::nonOpenersRules((int) $campaign->id);
        $probe = new Campaign([
            'workspace_id' => $workspace->id,
            'audience_type' => 'rules',
            'audience_tag_ids' => [],
            'audience_segment_id' => null,
            'audience_rules' => $rules,
        ]);
        $count = CampaignAudience::count($probe);

        $sample = [];
        if (! empty($args['include_sample']) && $count > 0) {
            $query = Contact::query()
                ->where('workspace_id', $workspace->id)
                ->active()
                ->subscribed()
                ->whereNotExists(function ($sub) {
                    $sub->selectRaw('1')
                        ->from('email_suppressions')
                        ->whereColumn('email_suppressions.email', 'contacts.email');
                    \App\Models\EmailSuppression::constrainActive($sub);
                });
            SegmentRuleEvaluator::apply($query, $rules, $workspace->id);
            $sample = $query->orderBy('id')->limit(10)->pluck('email')->all();
        }

        AssistantReportContext::put($workspace, $user, [
            'type' => 'non_openers',
            'audience' => 'non_openers',
            'campaign_id' => $campaign->id,
            'campaign_name' => $campaign->name,
            'count' => $count,
        ]);

        return [
            'type' => 'non_openers',
            'campaign' => [
                'id' => $campaign->id,
                'name' => $campaign->name,
            ],
            'recipients' => $count,
            'sample_emails' => $sample,
            'answer' => sprintf(
                '%s: %s contact%s received the email but did not open it.%s',
                $campaign->name,
                number_format($count),
                $count === 1 ? '' : 's',
                $count > 0 ? ' Say “create a segment for them” if you want to save this audience.' : '',
            ),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function createSegment(array $args, Workspace $workspace, User $user): array
    {
        if (! empty($args['use_last_non_openers'])) {
            $args['use_last_audience'] = true;
            $args['audience'] = $args['audience'] ?? 'non_openers';
        }

        $audience = strtolower(trim((string) ($args['audience'] ?? '')));
        $conditionType = strtolower(trim((string) ($args['condition_type'] ?? '')));

        if (! empty($args['use_last_audience'])) {
            $ctx = AssistantReportContext::get($workspace, $user);
            if (is_array($ctx) && ! empty($ctx['audience'])) {
                $audience = (string) $ctx['audience'];
            } elseif (($ctx['type'] ?? null) === 'non_openers') {
                $audience = 'non_openers';
            }
            if (empty($args['campaign_id']) && ! empty($ctx['campaign_id'])) {
                $args['campaign_id'] = (int) $ctx['campaign_id'];
            }
            if ($audience === '' && $conditionType === '') {
                throw new AssistantTranslationException(
                    'I don’t have a recent audience result to turn into a segment.',
                    'Ask about non-openers or clickers first, or say “create a clickers segment for the last campaign”.',
                );
            }
        }

        $campaignAudiences = ['openers', 'non_openers', 'clickers', 'non_clickers', 'received', 'not_received'];
        $rules = null;
        $campaign = null;
        $description = '';
        $defaultName = 'Segment';
        $summaryLabel = 'contacts';

        if (in_array($audience, $campaignAudiences, true)) {
            $resolveArgs = $args;
            if (empty($args['campaign_id']) && empty($args['campaign_name']) && empty($args['list_index'])) {
                $resolveArgs['use_latest'] = true;
            }
            $campaign = $this->resolveCampaign($resolveArgs, $workspace, $user);

            if ($campaign->status !== 'sent' && ! ((int) $campaign->sent_count > 0)) {
                throw new AssistantTranslationException(
                    'Only sent campaigns can be used for that segment.',
                    'Pick a campaign that has already been sent.',
                );
            }

            try {
                $withinDays = isset($args['within_days']) ? (int) $args['within_days'] : null;
                if ($withinDays !== null) {
                    $withinDays = max(1, min(3650, $withinDays));
                }
                // Time windows only apply to positive engagement (opened/clicked), not non-* audiences
                if ($withinDays !== null && ! in_array($audience, ['openers', 'clickers'], true)) {
                    $withinDays = null;
                }

                $rules = SegmentRuleEvaluator::validate(
                    SegmentRuleEvaluator::campaignAudienceRules((int) $campaign->id, $audience, $withinDays),
                    (int) $workspace->id,
                );
            } catch (\Illuminate\Validation\ValidationException $e) {
                throw new AssistantTranslationException(
                    'Could not build segment rules for that campaign.',
                    collect($e->errors())->flatten()->first() ?: null,
                );
            }

            $summaryLabel = match ($audience) {
                'openers' => $withinDays ? "openers in the last {$withinDays} days" : 'openers',
                'non_openers' => 'non-openers',
                'clickers' => $withinDays ? "clickers in the last {$withinDays} days" : 'clickers (link clicks)',
                'non_clickers' => 'non-clickers',
                'received' => 'recipients',
                'not_received' => 'non-recipients',
            };
            $defaultName = match ($audience) {
                'openers' => $withinDays
                    ? "Opened last {$withinDays}d — ".$campaign->name
                    : 'Openers — '.$campaign->name,
                'non_openers' => 'Non-openers — '.$campaign->name,
                'clickers' => $withinDays
                    ? "Clicked last {$withinDays}d — ".$campaign->name
                    : 'Clickers — '.$campaign->name,
                'non_clickers' => 'Non-clickers — '.$campaign->name,
                'received' => 'Recipients — '.$campaign->name,
                'not_received' => 'Did not receive — '.$campaign->name,
            };
            $description = match ($audience) {
                'openers' => $withinDays
                    ? "Contacts who opened “{$campaign->name}” in the last {$withinDays} days."
                    : 'Contacts who received “'.$campaign->name.'” and opened it.',
                'non_openers' => 'Contacts who received “'.$campaign->name.'” but did not open it.',
                'clickers' => $withinDays
                    ? "Contacts who clicked a link in “{$campaign->name}” in the last {$withinDays} days."
                    : 'Contacts who received “'.$campaign->name.'” and clicked a link.',
                'non_clickers' => 'Contacts who received “'.$campaign->name.'” but did not click a link.',
                'received' => 'Contacts who received “'.$campaign->name.'”.',
                'not_received' => 'Contacts who did not receive “'.$campaign->name.'”.',
            };
        } elseif ($conditionType === 'engagement_window') {
            $event = strtolower((string) ($args['event'] ?? 'open'));
            $operator = strtolower((string) ($args['operator'] ?? 'did'));
            $withinDays = isset($args['within_days']) ? (int) $args['within_days'] : 30;
            if (! in_array($event, ['open', 'click'], true)) {
                $event = 'open';
            }
            if (! in_array($operator, ['did', 'never'], true)) {
                $operator = 'did';
            }
            $condition = [
                'type' => 'engagement_window',
                'event' => $event,
                'operator' => $operator,
            ];
            if ($operator === 'did') {
                $condition['within_days'] = max(1, min(3650, $withinDays));
            }
            try {
                $rules = SegmentRuleEvaluator::validate([
                    'match' => 'all',
                    'conditions' => [$condition],
                ], (int) $workspace->id);
            } catch (\Illuminate\Validation\ValidationException $e) {
                throw new AssistantTranslationException(
                    'Could not build that engagement segment.',
                    collect($e->errors())->flatten()->first() ?: null,
                );
            }
            if ($operator === 'never') {
                $summaryLabel = $event === 'click' ? 'never-clicked contacts' : 'never-opened contacts';
                $defaultName = $event === 'click' ? 'Never clicked' : 'Never opened';
                $description = $event === 'click'
                    ? 'Contacts who have never clicked a link.'
                    : 'Contacts who have never opened an email.';
            } else {
                $days = (int) $condition['within_days'];
                $summaryLabel = $event === 'click'
                    ? "contacts who clicked in the last {$days} days"
                    : "contacts who opened in the last {$days} days";
                $defaultName = $event === 'click'
                    ? "Clicked last {$days} days"
                    : "Opened last {$days} days";
                $description = $event === 'click'
                    ? "Contacts who clicked a link in the last {$days} days."
                    : "Contacts who opened an email in the last {$days} days.";
            }
        } elseif ($conditionType === 'subscribed') {
            $withinDays = isset($args['within_days']) ? (int) $args['within_days'] : 7;
            $withinDays = max(1, min(3650, $withinDays));
            try {
                $rules = SegmentRuleEvaluator::validate([
                    'match' => 'all',
                    'conditions' => [[
                        'type' => 'subscribed',
                        'within_days' => $withinDays,
                    ]],
                ], (int) $workspace->id);
            } catch (\Illuminate\Validation\ValidationException $e) {
                throw new AssistantTranslationException(
                    'Could not build that subscribed segment.',
                    collect($e->errors())->flatten()->first() ?: null,
                );
            }
            $summaryLabel = "contacts subscribed in the last {$withinDays} days";
            $defaultName = "Subscribed last {$withinDays} days";
            $description = "Contacts who subscribed in the last {$withinDays} days.";
        } elseif ($conditionType === 'tag') {
            $tagName = trim((string) ($args['tag_name'] ?? ''));
            $tagIds = $args['tag_ids'] ?? null;
            if ((! is_array($tagIds) || $tagIds === []) && $tagName === '') {
                throw new AssistantTranslationException(
                    'Which tag should this segment include?',
                    'Example: “Create a segment for contacts with tag VIP”.',
                );
            }
            if ((! is_array($tagIds) || $tagIds === []) && $tagName !== '') {
                $tag = $workspace->contactTags()
                    ->whereRaw('LOWER(name) = ?', [mb_strtolower($tagName)])
                    ->first();
                if (! $tag) {
                    $tag = $workspace->contactTags()
                        ->where('name', 'like', '%'.$tagName.'%')
                        ->orderBy('name')
                        ->first();
                }
                if (! $tag) {
                    throw new AssistantTranslationException(
                        "I couldn’t find a tag matching “{$tagName}”.",
                        'Check the tag name in Tags, then try again.',
                    );
                }
                $tagIds = [$tag->id];
                $tagName = $tag->name;
            }
            try {
                $rules = SegmentRuleEvaluator::validate([
                    'match' => 'all',
                    'conditions' => [[
                        'type' => 'tag',
                        'operator' => 'has_any',
                        'tag_ids' => array_map('intval', (array) $tagIds),
                    ]],
                ], (int) $workspace->id);
            } catch (\Illuminate\Validation\ValidationException $e) {
                throw new AssistantTranslationException(
                    'Could not build that tag segment.',
                    collect($e->errors())->flatten()->first() ?: null,
                );
            }
            $label = $tagName !== '' ? $tagName : 'selected tags';
            $summaryLabel = "contacts with tag “{$label}”";
            $defaultName = 'Tag — '.$label;
            $description = "Contacts who have any of: {$label}.";
        } else {
            throw new AssistantTranslationException(
                'What should this segment include?',
                'Examples: “create a segment for clickers of the last campaign”, “non-openers for the last campaign”, “opened in the last 30 days”, “subscribed in the last 7 days”, or “contacts with tag VIP”.',
            );
        }

        $baseName = trim((string) ($args['name'] ?? ''));
        if ($baseName === '') {
            $baseName = $defaultName;
        }
        $baseName = mb_substr($baseName, 0, 255);
        $name = $this->uniqueSegmentName($workspace, $baseName);

        $segment = $workspace->segments()->create([
            'name' => $name,
            'description' => mb_substr($description, 0, 500),
            'rules' => $rules,
        ]);

        $probe = new Campaign([
            'workspace_id' => $workspace->id,
            'audience_type' => 'rules',
            'audience_tag_ids' => [],
            'audience_segment_id' => null,
            'audience_rules' => $rules,
        ]);
        $count = CampaignAudience::count($probe);

        $ctx = [
            'type' => 'segment_created',
            'audience' => $audience !== '' ? $audience : $conditionType,
            'count' => $count,
            'segment_id' => $segment->id,
        ];
        if ($campaign) {
            $ctx['campaign_id'] = $campaign->id;
            $ctx['campaign_name'] = $campaign->name;
        }
        AssistantReportContext::put($workspace, $user, $ctx);

        $answer = sprintf(
            'Created segment “%s” for %s (%s contact%s).',
            $segment->name,
            $summaryLabel.($campaign ? ' of “'.$campaign->name.'”' : ''),
            number_format($count),
            $count === 1 ? '' : 's',
        );

        $result = [
            'type' => 'segment_created',
            'segment' => [
                'id' => $segment->id,
                'name' => $segment->name,
            ],
            'recipients' => $count,
            'answer' => $answer,
            'links' => [
                ['label' => 'Open Segments', 'path' => '/workspaces/'.$workspace->id.'/segments'],
            ],
        ];
        if ($campaign) {
            $result['campaign'] = [
                'id' => $campaign->id,
                'name' => $campaign->name,
            ];
            $result['audience'] = $audience;
        }

        return $result;
    }

    private function uniqueSegmentName(Workspace $workspace, string $baseName): string
    {
        $name = $baseName;
        $n = 2;
        while ($workspace->segments()->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->exists()) {
            $suffix = ' ('.$n.')';
            $name = mb_substr($baseName, 0, 255 - mb_strlen($suffix)).$suffix;
            $n++;
            if ($n > 50) {
                $name = mb_substr($baseName, 0, 200).' '.Str::lower(Str::random(6));
                break;
            }
        }

        return $name;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function compareCampaigns(array $args, Workspace $workspace, User $user): array
    {
        $campaigns = $this->resolveCampaignList($args, $workspace, $user);

        try {
            $data = $this->engagement->engagementForCampaigns($campaigns);
        } catch (\InvalidArgumentException $e) {
            throw new AssistantTranslationException(
                $e->getMessage(),
                'Only campaigns with the same email design can be compared.',
            );
        }

        return [
            'type' => 'compare_campaigns',
            'campaigns' => $data['campaigns'],
            'summary' => $data['summary'],
            'answer' => sprintf(
                'Merged %d campaigns: open rate %s%%, click rate %s%% (%s unique opens / %s delivered).',
                count($data['campaigns']),
                $data['summary']['open_rate'] ?? 0,
                $data['summary']['click_rate'] ?? 0,
                number_format((int) ($data['summary']['unique_opens'] ?? 0)),
                number_format((int) ($data['summary']['delivered'] ?? 0)),
            ),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function exportSegmentEngagement(array $args, Workspace $workspace, User $user): array
    {
        // If the model asked for a segment export without a segment, treat as campaign recipients.
        if (empty($args['segment_id']) && empty($args['segment_name'])) {
            return $this->exportCampaignRecipients($args, $workspace, $user);
        }

        $segment = $this->resolveSegment($args, $workspace);
        $campaign = null;
        if (! empty($args['campaign_id']) || ! empty($args['campaign_name']) || ! empty($args['list_index'])) {
            $campaign = $this->resolveCampaign($args, $workspace, $user);
        }

        $path = 'assistant-exports/'.$workspace->id.'/'.Str::uuid().'.csv';
        Storage::disk('local')->put($path, '');

        $export = AssistantExport::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'segment_id' => $segment->id,
            'campaign_id' => $campaign?->id,
            'status' => 'pending',
            'file_path' => $path,
            'params' => [
                'type' => 'segment',
                'segment_id' => $segment->id,
                'segment_name' => $segment->name,
                'campaign_id' => $campaign?->id,
            ],
        ]);

        ProcessAssistantExport::dispatch($export);

        return [
            'type' => 'export_started',
            'export' => [
                'id' => $export->id,
                'status' => $export->status,
                'segment' => ['id' => $segment->id, 'name' => $segment->name],
                'campaign_id' => $campaign?->id,
            ],
            'answer' => sprintf(
                'Started CSV export for segment “%s”. I’ll let you know when the download is ready.',
                $segment->name,
            ),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function exportCampaignRecipients(array $args, Workspace $workspace, User $user): array
    {
        $campaign = $this->resolveCampaign($args, $workspace, $user);
        $audience = strtolower((string) ($args['audience'] ?? 'all'));
        if (! in_array($audience, ['all', 'openers', 'non_openers', 'clickers'], true)) {
            $audience = 'all';
        }

        $path = 'assistant-exports/'.$workspace->id.'/'.Str::uuid().'.csv';
        Storage::disk('local')->put($path, '');

        $export = AssistantExport::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'segment_id' => null,
            'campaign_id' => $campaign->id,
            'status' => 'pending',
            'file_path' => $path,
            'params' => [
                'type' => 'campaign_recipients',
                'campaign_id' => $campaign->id,
                'campaign_name' => $campaign->name,
                'audience' => $audience,
            ],
        ]);

        ProcessAssistantExport::dispatch($export);

        $label = match ($audience) {
            'openers' => 'openers',
            'non_openers' => 'non-openers',
            'clickers' => 'clickers',
            default => 'recipients',
        };

        return [
            'type' => 'export_started',
            'export' => [
                'id' => $export->id,
                'status' => $export->status,
                'campaign' => ['id' => $campaign->id, 'name' => $campaign->name],
                'audience' => $audience,
            ],
            'answer' => sprintf(
                'Started CSV export of %s for “%s”. I’ll let you know when the download is ready.',
                $label,
                $campaign->name,
            ),
        ];
    }

    /**
     * @param  array<string, mixed>  $args
     */
    private function resolveCampaign(array $args, Workspace $workspace, ?User $user = null): Campaign
    {
        $base = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->where('is_test', false);

        if (! empty($args['list_index'])) {
            $index = max(1, (int) $args['list_index']);
            $campaign = null;

            if ($user) {
                $listed = AssistantCampaignContext::get($workspace, $user);
                if (is_array($listed) && isset($listed[$index - 1]['id'])) {
                    $campaign = (clone $base)->where('id', (int) $listed[$index - 1]['id'])->first();
                }
            }

            if (! $campaign) {
                // Fallback: Nth most recent campaign (same order as list_campaigns)
                $campaign = (clone $base)
                    ->orderByDesc('sent_at')
                    ->orderByDesc('id')
                    ->skip($index - 1)
                    ->first();
            }

            if (! $campaign) {
                throw new AssistantTranslationException(
                    "I couldn’t find campaign number {$index} from the recent list.",
                    'Ask for “last N campaigns” again, then say “campaign number 1”.',
                );
            }

            return $campaign;
        }

        if (! empty($args['campaign_id'])) {
            $campaign = (clone $base)->where('id', (int) $args['campaign_id'])->first();
            if (! $campaign) {
                throw new AssistantTranslationException(
                    'Campaign not found in this workspace.',
                    'If you meant an item from the list, say “campaign number 1” (not the database ID).',
                );
            }

            return $campaign;
        }

        if (! empty($args['campaign_name'])) {
            $name = trim((string) $args['campaign_name']);
            $campaign = (clone $base)
                ->where('name', 'like', '%'.$name.'%')
                ->orderByDesc('sent_at')
                ->orderByDesc('id')
                ->first();
            if (! $campaign) {
                throw new AssistantTranslationException(
                    "No campaign matching “{$name}” in this workspace.",
                    'Use the exact campaign name, or “campaign number 1” from the last list.',
                );
            }

            return $campaign;
        }

        // Default: most recently sent campaign
        $campaign = (clone $base)
            ->where(function ($q) {
                $q->where('status', 'sent')
                    ->orWhere(function ($q2) {
                        $q2->where('status', 'sending')->where('sent_count', '>', 0);
                    });
            })
            ->orderByDesc('sent_at')
            ->orderByDesc('id')
            ->first();

        if (! $campaign) {
            throw new AssistantTranslationException(
                'No sent campaigns yet in this workspace.',
                'Send a campaign first, then ask again.',
            );
        }

        return $campaign;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return \Illuminate\Support\Collection<int, Campaign>
     */
    private function resolveCampaignList(array $args, Workspace $workspace, ?User $user = null)
    {
        $ids = [];
        if (! empty($args['campaign_ids']) && is_array($args['campaign_ids'])) {
            $ids = array_map('intval', $args['campaign_ids']);
        }

        if ($ids === [] && ! empty($args['campaign_names']) && is_array($args['campaign_names'])) {
            foreach ($args['campaign_names'] as $name) {
                $c = $this->resolveCampaign(['campaign_name' => $name], $workspace, $user);
                $ids[] = $c->id;
            }
        }

        $ids = array_values(array_unique(array_filter($ids)));
        if (count($ids) < 2) {
            throw new AssistantTranslationException(
                'Provide at least two campaign IDs (same email design) to compare.',
                'Example: “Compare campaigns 12 and 15”.',
            );
        }

        $campaigns = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->where('is_test', false)
            ->whereIn('id', $ids)
            ->get();

        if ($campaigns->count() !== count($ids)) {
            throw new AssistantTranslationException('One or more campaigns were not found in this workspace.');
        }

        return $campaigns;
    }

    /**
     * @param  array<string, mixed>  $args
     */
    private function resolveSegment(array $args, Workspace $workspace): Segment
    {
        if (! empty($args['segment_id'])) {
            $segment = Segment::query()
                ->where('workspace_id', $workspace->id)
                ->where('id', (int) $args['segment_id'])
                ->first();
            if (! $segment) {
                throw new AssistantTranslationException('Segment not found in this workspace.');
            }

            return $segment;
        }

        if (! empty($args['segment_name'])) {
            $name = trim((string) $args['segment_name']);
            $segment = Segment::query()
                ->where('workspace_id', $workspace->id)
                ->where('name', 'like', '%'.$name.'%')
                ->orderBy('name')
                ->first();
            if (! $segment) {
                throw new AssistantTranslationException(
                    "No segment matching “{$name}”.",
                    'Use the exact segment name or ID.',
                );
            }

            return $segment;
        }

        throw new AssistantTranslationException(
            'Specify a segment by name or ID to export.',
            'Example: “Export segment VIP”.',
        );
    }

    /** @param  array<string, mixed>  $summary */
    private function formatEngagementAnswer(string $name, array $summary): string
    {
        return sprintf(
            '%s — open rate %s%% (%s unique opens), click rate %s%% (%s unique clicks), delivered %s / recipients %s.',
            $name,
            $summary['open_rate'] ?? 0,
            number_format((int) ($summary['unique_opens'] ?? 0)),
            $summary['click_rate'] ?? 0,
            number_format((int) ($summary['unique_clicks'] ?? 0)),
            number_format((int) ($summary['delivered'] ?? 0)),
            number_format((int) ($summary['recipients'] ?? 0)),
        );
    }
}
