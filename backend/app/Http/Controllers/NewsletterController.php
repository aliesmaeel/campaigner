<?php

namespace App\Http\Controllers;

use App\Jobs\SendBlast;
use App\Mail\CampaignMail;
use App\Models\Contact;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Models\Workspace;
use App\Support\CampaignAudience;
use App\Support\CampaignSendGuard;
use App\Support\EmailHtml;
use App\Services\CampaignEngagementService;
use App\Services\NewsletterEngagementService;
use App\Services\Rss\NewsletterRssService;
use App\Services\Rss\RssFeedException;
use App\Support\NewsletterScheduler;
use App\Support\ReportPeriod;
use App\Support\WorkspaceSending;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class NewsletterController extends Controller
{
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.read');

        $newsletters = $workspace->newsletters()
            ->with('audienceSegment:id,name')
            ->orderBy('created_at', 'desc')
            ->paginate($request->get('per_page', 25));

        return response()->json($newsletters);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.write');

        $validator = Validator::make($request->all(), $this->rules(true, $workspace));
        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $fromEmailError = WorkspaceSending::fromEmailError($workspace, $request->from_email);
        if ($fromEmailError) {
            return $fromEmailError;
        }

        $data = $this->payload($request, $workspace);

        $newsletter = $workspace->newsletters()->create(array_merge($data, [
            'user_id' => auth()->id(),
            'runs_count' => 0,
        ]));

        $this->syncNextRunAt($newsletter);

        return response()->json($newsletter->fresh(), 201);
    }

    public function show(Workspace $workspace, Newsletter $newsletter): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.read');
        $this->authorizeNewsletter($workspace, $newsletter);

        return response()->json($newsletter);
    }

    public function update(Request $request, Workspace $workspace, Newsletter $newsletter): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.write');
        $this->authorizeNewsletter($workspace, $newsletter);

        $validator = Validator::make($request->all(), $this->rules(false, $workspace));
        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if ($request->has('from_email')) {
            $fromEmailError = WorkspaceSending::fromEmailError($workspace, $request->from_email);
            if ($fromEmailError) {
                return $fromEmailError;
            }
        }

        $data = $this->payload($request, $workspace, $newsletter);
        $newsletter->update($data);

        $this->syncNextRunAt($newsletter->fresh());

        return response()->json($newsletter->fresh());
    }

    public function destroy(Workspace $workspace, Newsletter $newsletter): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.delete');
        $this->authorizeNewsletter($workspace, $newsletter);

        $newsletter->delete();

        return response()->json(['message' => 'Newsletter deleted successfully']);
    }

    public function pause(Workspace $workspace, Newsletter $newsletter): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.write');
        $this->authorizeNewsletter($workspace, $newsletter);

        $newsletter->update(['status' => 'paused', 'next_run_at' => null]);

        return response()->json($newsletter->fresh());
    }

    public function resume(Workspace $workspace, Newsletter $newsletter): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.write');
        $this->authorizeNewsletter($workspace, $newsletter);

        $newsletter->update(['status' => 'active']);
        $this->syncNextRunAt($newsletter->fresh());

        return response()->json($newsletter->fresh());
    }

    public function previewHtml(Workspace $workspace, Newsletter $newsletter, NewsletterRssService $rss): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.send');
        $this->authorizeNewsletter($workspace, $newsletter);

        $contentHtml = $newsletter->content_html;
        if ($rss->isRss($newsletter)) {
            try {
                $digest = $rss->prepareDigest($newsletter);
            } catch (RssFeedException $e) {
                return response()->json(['message' => $e->getMessage()], 422);
            }
            if ($digest === null) {
                return response()->json(['message' => 'No new RSS items to preview. All recent posts were already emailed.'], 422);
            }
            $contentHtml = $digest['html'];
        } elseif (empty($contentHtml)) {
            return response()->json(['message' => 'Newsletter has no content. Please design your email first.'], 422);
        }

        $contact = $this->previewContact($workspace);

        $run = new NewsletterRun([
            'workspace_id' => $workspace->id,
            'subject'      => $newsletter->subject,
            'from_name'    => $newsletter->from_name,
            'from_email'   => $newsletter->from_email,
            'reply_to'     => $newsletter->reply_to,
            'content_html' => $contentHtml,
        ]);
        $run->id = 0;

        $html = CampaignMail::renderForContact($run, $contact);

        return response()->json([
            'html'    => $html,
            'subject' => $newsletter->subject,
        ]);
    }

    public function testFeed(Request $request, Workspace $workspace, Newsletter $newsletter, NewsletterRssService $rss): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.write');
        $this->authorizeNewsletter($workspace, $newsletter);

        $validated = $request->validate([
            'rss_feed_url'  => ['required', 'url', 'max:2048'],
            'rss_max_items' => ['nullable', 'integer', 'between:1,10'],
            'rss_field_map' => ['nullable', 'array'],
            'rss_field_map.title' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.link' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.guid' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.excerpt' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.published_at' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
        ]);

        try {
            $result = $rss->previewFeed(
                $validated['rss_feed_url'],
                (int) ($validated['rss_max_items'] ?? $newsletter->rss_max_items ?? 10),
                $this->normalizeRssFieldMap($validated['rss_field_map'] ?? null),
            );
        } catch (RssFeedException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'items'            => $result['items'],
            'count'            => count($result['items']),
            'available_fields' => $result['available_fields'],
        ]);
    }

    public function sendNow(Workspace $workspace, Newsletter $newsletter, NewsletterRssService $rss): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'newsletters.send');
        $this->authorizeNewsletter($workspace, $newsletter);

        $digest = null;
        if ($rss->isRss($newsletter)) {
            if (! $rss->hasFeedConfigured($newsletter)) {
                return response()->json(['message' => 'RSS feed URL is required before sending.'], 422);
            }
            try {
                $digest = $rss->prepareDigest($newsletter);
            } catch (RssFeedException $e) {
                return response()->json(['message' => $e->getMessage()], 422);
            }
            if ($digest === null) {
                return response()->json(['message' => 'No new RSS items to send. All recent posts were already emailed.'], 422);
            }
        } elseif (empty($newsletter->content_html)) {
            return response()->json(['message' => 'Newsletter has no content. Please design your email first.'], 422);
        }

        $probe = new NewsletterRun([
            'workspace_id'        => $newsletter->workspace_id,
            'from_email'          => $newsletter->from_email,
            'audience_type'       => $newsletter->audience_type,
            'audience_tag_ids'    => $newsletter->audience_tag_ids,
            'audience_segment_id' => $newsletter->audience_segment_id,
        ]);
        $probe->setRelation('workspace', $workspace);

        if (!WorkspaceSending::canSendCampaigns($workspace)) {
            return WorkspaceSending::sesNotVerifiedError($workspace);
        }

        $fromEmailError = WorkspaceSending::fromEmailError($workspace, $newsletter->from_email);
        if ($fromEmailError) {
            return $fromEmailError;
        }

        if (CampaignAudience::count($probe) === 0) {
            return response()->json([
                'message'    => 'No subscribed, active contacts match this newsletter\'s audience. Add contacts before sending.',
                'recipients' => 0,
            ], 422);
        }

        $limitInfo = CampaignSendGuard::monthlyLimitInfo($workspace, $probe);
        if ($limitInfo !== null) {
            $reason = $limitInfo['reason'] ?? 'monthly_limit';
            $message = match ($reason) {
                'payg_spend_cap' => "Sending this newsletter would exceed your PAYG spend cap. Raise your spend cap or wait for the next billing period.",
                'payg_billing_hold' => "Email overage billing failed previously, so further overage sends are on hold. Resolve the unpaid invoice or contact support.",
                default => "Sending this newsletter would exceed your monthly email limit ({$limitInfo['limit']}) on the {$limitInfo['plan_name']} plan. You have {$limitInfo['remaining']} email(s) left and this send would reach {$limitInfo['audience']} contacts. Upgrade your plan or enable Pay-As-You-Go to send more.",
            };

            return response()->json([
                'message'       => $message,
                'limit_reached' => 'emails_per_month',
                'reason'        => $reason,
                'used'          => $limitInfo['used'],
                'limit'         => $limitInfo['limit'],
                'audience'      => $limitInfo['audience'],
            ], 402);
        }

        $run = app(NewsletterScheduler::class)->materializeRun($newsletter);
        $html = $digest['html'] ?? $run->content_html;
        $run->update([
            'content_html' => EmailHtml::hostImagesInHtml($html, $workspace->id),
            'content_json' => $digest !== null ? null : $run->content_json,
        ]);
        $run->refresh();

        if ($digest !== null) {
            $rss->markSeen($newsletter, $digest['guids']);
        }

        $recipients = CampaignAudience::count($run);
        SendBlast::dispatch($run);

        return response()->json([
            'message'    => 'Newsletter queued for sending',
            'recipients' => $recipients,
            'rss_items'  => $digest !== null ? count($digest['guids']) : null,
        ]);
    }

    public function engagement(Request $request, Workspace $workspace, Newsletter $newsletter, NewsletterEngagementService $engagement): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'reports.read');
        $this->authorizeNewsletter($workspace, $newsletter);

        return response()->json($engagement->engagement($newsletter, ReportPeriod::fromRequest($request)));
    }

    public function runEngagement(Request $request, Workspace $workspace, Newsletter $newsletter, NewsletterRun $run, CampaignEngagementService $engagement): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'reports.read');
        $this->authorizeNewsletter($workspace, $newsletter);
        $this->authorizeRun($newsletter, $run);

        return response()->json($engagement->engagement($run, ReportPeriod::fromRequest($request)));
    }

    public function runEngagementRecipients(Request $request, Workspace $workspace, Newsletter $newsletter, NewsletterRun $run, CampaignEngagementService $engagement): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'reports.read');
        $this->authorizeNewsletter($workspace, $newsletter);
        $this->authorizeRun($newsletter, $run);

        $validated = $request->validate(array_merge(ReportPeriod::rules(), [
            'type'     => 'required|in:opens,clicks,unsubscribes,spam_reports,failed,bounced',
            'link_url' => 'nullable|string|max:2048',
            'page'     => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:200',
        ]));

        return response()->json($engagement->recipients(
            $run,
            $validated['type'],
            (int) ($validated['page'] ?? 1),
            (int) ($validated['per_page'] ?? 50),
            $validated['link_url'] ?? null,
            ReportPeriod::parse($validated['from'] ?? null, $validated['to'] ?? null),
        ));
    }

    public function runEngagementExport(Request $request, Workspace $workspace, Newsletter $newsletter, NewsletterRun $run, CampaignEngagementService $engagement): StreamedResponse
    {
        $this->authorizeWorkspace($workspace, 'reports.read');
        $this->authorizeNewsletter($workspace, $newsletter);
        $this->authorizeRun($newsletter, $run);

        $validated = $request->validate(array_merge(ReportPeriod::rules(), [
            'type'     => 'required|in:opens,clicks,unsubscribes,spam_reports,failed,bounced',
            'link_url' => 'nullable|string|max:2048',
        ]));

        $type    = $validated['type'];
        $linkUrl = $validated['link_url'] ?? null;
        $period  = ReportPeriod::parse($validated['from'] ?? null, $validated['to'] ?? null);

        $filename = $engagement->exportFilename($run, $type, $linkUrl);

        return response()->streamDownload(
            function () use ($engagement, $run, $type, $linkUrl, $period) {
                $handle = fopen('php://output', 'w');
                if ($handle === false) {
                    return;
                }
                $engagement->streamExport($run, $type, $handle, $linkUrl, $period);
                fclose($handle);
            },
            $filename,
            ['Content-Type' => 'text/csv; charset=UTF-8'],
        );
    }

    private function rules(bool $creating, Workspace $workspace): array
    {
        $required = $creating ? 'required' : 'sometimes';

        return [
            'name'               => [$required, 'string', 'max:255'],
            'subject'            => [$required, 'string', 'max:255'],
            'from_name'          => [$required, 'string', 'max:255'],
            'from_email'         => [$required, 'email', 'max:255'],
            'reply_to'           => ['nullable', 'email', 'max:255'],
            'content_source'     => ['sometimes', 'in:manual,rss'],
            'rss_feed_url'       => ['nullable', 'url', 'max:2048'],
            'rss_max_items'      => ['nullable', 'integer', 'between:1,10'],
            'rss_field_map'      => ['nullable', 'array'],
            'rss_field_map.title' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.link' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.guid' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.excerpt' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'rss_field_map.published_at' => ['nullable', 'string', 'max:64', 'regex:/^[A-Za-z_][\w.-]*$/'],
            'content_html'       => ['nullable', 'string'],
            'content_json'       => ['nullable', 'array'],
            'audience_type'      => ['sometimes', 'in:all,tags,segment'],
            'audience_tag_ids'   => ['nullable', 'array'],
            'audience_tag_ids.*' => ['exists:contact_tags,id'],
            'audience_segment_id' => [
                'nullable',
                'integer',
                Rule::exists('segments', 'id')->where('workspace_id', $workspace->id),
            ],
            'frequency'          => [$required, 'in:weekly,monthly'],
            'day_of_week'        => ['nullable', 'integer', 'between:0,6', 'required_if:frequency,weekly'],
            'day_of_month'       => ['nullable', 'integer', 'between:0,31', 'required_if:frequency,monthly'],
            'send_time'          => [$required, 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'timezone'           => ['nullable', 'timezone'],
            'status'             => ['sometimes', 'in:active,paused'],
        ];
    }

    private function payload(Request $request, Workspace $workspace, ?Newsletter $newsletter = null): array
    {
        $data = $request->only([
            'name', 'subject', 'from_name', 'from_email', 'reply_to',
            'content_source', 'rss_feed_url', 'rss_max_items', 'rss_field_map',
            'content_html', 'content_json', 'audience_type', 'audience_tag_ids', 'audience_segment_id',
            'frequency', 'day_of_week', 'day_of_month', 'send_time', 'timezone', 'status',
        ]);

        if (array_key_exists('content_source', $data) || array_key_exists('rss_feed_url', $data) || array_key_exists('rss_field_map', $data)) {
            $source = $data['content_source'] ?? $newsletter?->content_source ?? 'manual';
            $data['content_source'] = $source;
            if ($source === 'manual') {
                $data['rss_feed_url'] = null;
                $data['rss_field_map'] = null;
            } elseif (array_key_exists('rss_feed_url', $data) && is_string($data['rss_feed_url'])) {
                $data['rss_feed_url'] = trim($data['rss_feed_url']);
            }
            if (array_key_exists('rss_max_items', $data) && $data['rss_max_items'] !== null) {
                $data['rss_max_items'] = max(1, min(10, (int) $data['rss_max_items']));
            }
            if (array_key_exists('rss_field_map', $data)) {
                $data['rss_field_map'] = $this->normalizeRssFieldMap($data['rss_field_map']);
            }
        }

        if (array_key_exists('audience_type', $data) || array_key_exists('audience_segment_id', $data)) {
            $audienceType = $data['audience_type'] ?? $newsletter?->audience_type ?? 'all';
            if ($audienceType === 'segment') {
                $data['audience_tag_ids'] = [];
                $segmentId = $data['audience_segment_id'] ?? $newsletter?->audience_segment_id;
                $data['audience_segment_id'] = $segmentId;
                if (empty($segmentId)) {
                    throw ValidationException::withMessages([
                        'audience_segment_id' => ['Select a segment.'],
                    ]);
                }
            } elseif ($audienceType === 'tags') {
                $data['audience_segment_id'] = null;
            } else {
                $data['audience_segment_id'] = null;
                $data['audience_tag_ids'] = [];
            }
        }

        if (!empty($data['content_html'])) {
            $data['content_html'] = EmailHtml::hostImagesInHtml($data['content_html'], $workspace->id);
        }

        return $data;
    }

    private function normalizeRssFieldMap(mixed $map): ?array
    {
        if (! is_array($map)) {
            return null;
        }

        $keys = ['title', 'link', 'guid', 'excerpt', 'published_at'];
        $normalized = [];
        foreach ($keys as $key) {
            $value = $map[$key] ?? null;
            if (! is_string($value)) {
                continue;
            }
            $value = trim($value);
            if ($value === '') {
                continue;
            }
            $normalized[$key] = $value;
        }

        return $normalized === [] ? null : $normalized;
    }

    private function syncNextRunAt(Newsletter $newsletter): void
    {
        if ($newsletter->status !== 'active') {
            return;
        }

        $newsletter->update([
            'next_run_at' => $newsletter->computeNextRunAt(Carbon::now()),
        ]);
    }

    private function previewContact(Workspace $workspace): Contact
    {
        $contact = $workspace->contacts()->active()->subscribed()->first();

        if ($contact) {
            return $contact;
        }

        $fallback = new Contact([
            'workspace_id' => $workspace->id,
            'email'        => 'preview@example.com',
            'first_name'   => 'Preview',
            'last_name'    => 'Contact',
            'is_active'    => true,
        ]);
        $fallback->id = 0;

        return $fallback;
    }

    private function authorizeNewsletter(Workspace $workspace, Newsletter $newsletter): void
    {
        if ($newsletter->workspace_id !== $workspace->id) {
            abort(404, 'Newsletter not found');
        }
    }

    private function authorizeRun(Newsletter $newsletter, NewsletterRun $run): void
    {
        if ($run->newsletter_id !== $newsletter->id) {
            abort(404, 'Newsletter run not found');
        }
    }
}
