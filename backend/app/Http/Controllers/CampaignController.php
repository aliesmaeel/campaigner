<?php

namespace App\Http\Controllers;

use App\Jobs\SendBlast;
use App\Mail\CampaignMail;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Workspace;
use App\Support\CampaignAudience;
use App\Support\CampaignSendGuard;
use App\Support\EmailHtml;
use App\Support\ReportPeriod;
use App\Support\SegmentRuleEvaluator;
use App\Support\WorkspaceSending;
use App\Services\CampaignDesignPdfService;
use App\Services\CampaignEngagementService;
use App\Services\EngagementReportPdfService;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CampaignController extends Controller
{
    /** When true, this controller operates on test emails only. */
    protected bool $isTestMode = false;

    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeCampaignList($workspace);

        // Slim rows: omit content_html/content_json so list stays fast during blasts.
        $campaigns = $workspace->campaigns()
            ->when($this->isTestMode, fn($q) => $q->tests(), fn($q) => $q->regular())
            ->with('audienceSegment:id,name')
            ->select([
                'id',
                'workspace_id',
                'user_id',
                'is_test',
                'name',
                'subject',
                'ab_enabled',
                'ab_type',
                'subject_b',
                'ab_split_percent',
                'from_name',
                'from_email',
                'reply_to',
                'content_fingerprint',
                'design_theme_name',
                'status',
                'failure_reason',
                'audience_type',
                'audience_tag_ids',
                'audience_segment_id',
                'audience_emails',
                'scheduled_at',
                'scheduled_at_b',
                'timezone',
                'optimize_send_time',
                'sent_at',
                'sending_started_at',
                'total_recipients',
                'sent_count',
                'failed_count',
                'created_at',
                'updated_at',
            ])
            ->orderBy('created_at', 'desc')
            ->paginate($request->get('per_page', 25));

        return response()->json($campaigns);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeCampaignWrite($workspace);

        $validator = Validator::make($request->all(), [
            'name'       => 'required|string|max:255',
            'subject'    => 'required|string|max:255',
            'from_name'  => 'required|string|max:255',
            'from_email' => 'required|email|max:255',
            'reply_to'   => 'nullable|email|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $fromEmailError = WorkspaceSending::fromEmailError($workspace, $request->from_email);
        if ($fromEmailError) {
            return $fromEmailError;
        }

        $campaign = $workspace->campaigns()->create([
            'user_id'       => auth()->id(),
            'is_test'       => $this->isTestMode,
            'name'          => $request->name,
            'subject'       => $request->subject,
            'from_name'     => $request->from_name,
            'from_email'    => $request->from_email,
            'reply_to'      => $request->reply_to,
            'status'        => 'draft',
            'audience_type' => $this->isTestMode ? 'emails' : 'all',
        ]);

        return response()->json($campaign, 201);
    }

    public function show(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignList($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        return response()->json($campaign);
    }

    public function update(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignWrite($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (in_array($campaign->status, ['sending', 'sent'])) {
            return response()->json(['message' => 'Cannot edit a campaign that has already been sent'], 422);
        }
        // failed stays editable so the user can fix domain/from/audience and retry.

        $rules = [
            'name'              => 'sometimes|string|max:255',
            'subject'           => 'sometimes|string|max:255',
            'from_name'         => 'sometimes|string|max:255',
            'from_email'        => 'sometimes|email|max:255',
            'reply_to'          => 'nullable|email|max:255',
            'content_html'       => 'nullable|string',
            'content_json'       => 'nullable|array',
            'design_theme_name'  => 'nullable|string|max:255',
            'scheduled_at'       => 'nullable|date|after:now',
        ];

        if ($this->isTestMode) {
            $rules['audience_emails']   = 'sometimes|array|min:1|max:' . Campaign::MAX_TEST_RECIPIENTS;
            $rules['audience_emails.*'] = 'email|max:255';
        } else {
            $rules['ab_enabled']           = 'sometimes|boolean';
            $rules['ab_type']              = 'nullable|in:subject,send_time|required_if:ab_enabled,true';
            $rules['subject_b']            = 'nullable|string|max:255|required_if:ab_type,subject';
            $rules['ab_split_percent']     = 'nullable|integer|min:10|max:90';
            $rules['optimize_send_time']   = 'sometimes|boolean';
            $rules['timezone']             = 'nullable|timezone';
            $rules['audience_type']        = 'sometimes|in:all,tags,segment';
            $rules['audience_tag_ids']     = 'nullable|array';
            $rules['audience_tag_ids.*']   = 'exists:contact_tags,id';
            $rules['audience_segment_id']  = [
                'nullable',
                'integer',
                Rule::exists('segments', 'id')->where('workspace_id', $workspace->id),
            ];
        }

        $validator = Validator::make($request->all(), $rules);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if ($request->has('from_email')) {
            $fromEmailError = WorkspaceSending::fromEmailError($workspace, $request->from_email);
            if ($fromEmailError) {
                return $fromEmailError;
            }
        }

        $data = $request->only([
            'name',
            'subject',
            'from_name',
            'from_email',
            'reply_to',
            'content_html',
            'content_json',
            'design_theme_name',
            'scheduled_at',
        ]);

        if (!$this->isTestMode && $request->has('ab_enabled')) {
            $abEnabled = (bool) $request->boolean('ab_enabled');
            $abType = $abEnabled ? $request->input('ab_type') : null;
            $data['ab_enabled'] = $abEnabled;
            $data['ab_type'] = $abType;
            $data['ab_split_percent'] = $abEnabled
                ? (int) ($request->input('ab_split_percent') ?? $campaign->ab_split_percent ?? 50)
                : 50;
            $data['subject_b'] = ($abEnabled && $abType === 'subject')
                ? $request->input('subject_b')
                : null;
            if (!$abEnabled || $abType !== 'send_time') {
                $data['scheduled_at_b'] = null;
            }
            if ($abEnabled && $abType === 'send_time') {
                $data['optimize_send_time'] = false;
            }
        }

        if (!$this->isTestMode && $request->has('optimize_send_time')) {
            $optimize = (bool) $request->boolean('optimize_send_time');
            $abType = $data['ab_type'] ?? $campaign->ab_type;
            $abEnabled = array_key_exists('ab_enabled', $data)
                ? (bool) $data['ab_enabled']
                : (bool) $campaign->ab_enabled;
            if ($optimize && $abEnabled && $abType === 'send_time') {
                return response()->json([
                    'message' => 'Send-time optimization cannot be combined with send-time A/B testing.',
                ], 422);
            }
            $data['optimize_send_time'] = $optimize;
        }

        if (!$this->isTestMode && $request->filled('timezone')) {
            $data['timezone'] = $request->input('timezone');
        }

        if ($this->isTestMode) {
            if ($request->has('audience_emails')) {
                $emails = CampaignAudience::normalizeEmails($request->input('audience_emails', []));
                if ($emails === []) {
                    return response()->json([
                        'message' => CampaignAudience::zeroRecipientsMessage($campaign),
                    ], 422);
                }
                if (count($emails) > Campaign::MAX_TEST_RECIPIENTS) {
                    return response()->json([
                        'message' => 'Test emails can have at most ' . Campaign::MAX_TEST_RECIPIENTS . ' recipients.',
                    ], 422);
                }
                $data['audience_type']   = 'emails';
                $data['audience_emails'] = $emails;
                $data['audience_tag_ids'] = null;
                $data['audience_segment_id'] = null;
            }
        } else {
            if ($request->has('audience_type')) {
                $data['audience_type'] = $request->audience_type;
            }
            if ($request->has('audience_tag_ids')) {
                $data['audience_tag_ids'] = $request->audience_tag_ids;
            }
            if ($request->has('audience_segment_id') || $request->has('audience_type')) {
                $audienceType = $data['audience_type'] ?? $campaign->audience_type;
                if ($audienceType === 'segment') {
                    $data['audience_segment_id'] = $request->input('audience_segment_id', $campaign->audience_segment_id);
                    $data['audience_tag_ids'] = [];
                    if (empty($data['audience_segment_id'])) {
                        return response()->json([
                            'message' => 'Validation failed',
                            'errors' => ['audience_segment_id' => ['Select a segment.']],
                        ], 422);
                    }
                } elseif ($audienceType === 'tags') {
                    $data['audience_segment_id'] = null;
                } else {
                    $data['audience_segment_id'] = null;
                    $data['audience_tag_ids'] = [];
                }
            }
        }

        if (!empty($data['content_html'])) {
            $data['content_html'] = EmailHtml::hostImagesInHtml($data['content_html'], $workspace->id);
        }

        $campaign->update($data);

        return response()->json($campaign->fresh());
    }

    public function destroy(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignDelete($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($campaign->status === 'sending') {
            return response()->json(['message' => 'Cannot delete a campaign that is currently sending'], 422);
        }

        $campaign->delete();

        return response()->json(['message' => 'Campaign deleted successfully']);
    }

    public function bulkDestroy(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeCampaignDelete($workspace);

        $validator = Validator::make($request->all(), [
            'campaign_ids'   => 'required|array|min:1',
            'campaign_ids.*' => 'integer',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $ids = array_values(array_unique(array_map('intval', $request->campaign_ids)));

        $scope = $workspace->campaigns()
            ->when($this->isTestMode, fn($q) => $q->tests(), fn($q) => $q->regular());

        $sendingIds = (clone $scope)
            ->whereIn('id', $ids)
            ->where('status', 'sending')
            ->pluck('id')
            ->all();

        $deletableIds = array_values(array_diff($ids, $sendingIds));

        if ($deletableIds === []) {
            $label = $this->isTestMode ? 'test emails' : 'campaigns';
            return response()->json(['message' => "Cannot delete {$label} that are currently sending"], 422);
        }

        $deleted = (clone $scope)->whereIn('id', $deletableIds)->delete();

        $label = $this->isTestMode ? 'test email' : 'campaign';
        $message = "Deleted {$deleted} {$label}" . ($deleted === 1 ? '' : 's') . ' successfully';
        if (count($sendingIds) > 0) {
            $message .= '; ' . count($sendingIds) . ' skipped (currently sending)';
        }

        return response()->json([
            'message'  => $message,
            'deleted'  => $deleted,
            'skipped'  => count($sendingIds),
        ]);
    }

    public function send(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignSend($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (!in_array($campaign->status, ['draft', 'scheduled', 'failed'], true)) {
            return response()->json([
                'message' => ($this->isTestMode ? 'Test email' : 'Campaign') . ' cannot be sent in its current status',
            ], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Email has no content. Please design your email first.'], 422);
        }

        $recipientError = $this->noRecipientsError($campaign);
        if ($recipientError) {
            return $recipientError;
        }

        $sesError = $this->sesVerificationErrorForSend($workspace, $campaign);
        if ($sesError) {
            return $sesError;
        }

        $limitError = $this->planLimitErrorForSend($workspace, $campaign);
        if ($limitError) {
            return $limitError;
        }

        if ($campaign->isSendTimeAb()) {
            return response()->json([
                'message' => 'Send-time A/B campaigns must be scheduled with two send times.',
            ], 422);
        }

        if (!$this->isTestMode) {
            $validator = Validator::make($request->all(), [
                'optimize_send_time' => 'sometimes|boolean',
                'timezone'           => 'nullable|timezone',
            ]);
            if ($validator->fails()) {
                return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
            }

            if ($request->has('optimize_send_time')) {
                $campaign->optimize_send_time = (bool) $request->boolean('optimize_send_time');
            }
            if ($request->filled('timezone')) {
                $campaign->timezone = $request->input('timezone');
            }
        }

        $recipients = CampaignAudience::count($campaign);
        $campaign->update([
            'scheduled_at'        => null,
            'scheduled_at_b'      => null,
            'optimize_send_time'  => (bool) $campaign->optimize_send_time,
            'timezone'            => $campaign->timezone,
            'sending_started_at'  => now(),
        ]);
        // Image hosting runs inside SendBlast (queue) so the HTTP send path stays thin.
        SendBlast::dispatch($campaign);

        return response()->json([
            'message'    => ($this->isTestMode ? 'Test email' : 'Campaign') . ' queued for sending',
            'recipients' => $recipients,
        ]);
    }

    /**
     * Render the email HTML as it would be sent (for debugging).
     */
    public function previewHtml(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignSend($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
        }

        $contact = $this->previewContact($workspace, $campaign);
        $html    = CampaignMail::renderForContact($campaign, $contact);

        return response()->json([
            'html'            => $html,
            'subject'         => $campaign->subject,
            'preview_contact' => [
                'id'    => $contact->id,
                'email' => $contact->email,
                'name'  => CampaignMail::mergeTags($contact)['{{name}}'],
            ],
        ]);
    }

    /**
     * Download the design as a PDF (no merge-tag substitution — this is the raw design).
     * GET renders the saved design; POST with `html` renders the editor's current, unsaved design.
     */
    public function designPdf(Request $request, Workspace $workspace, Campaign $campaign, CampaignDesignPdfService $pdf): Response
    {
        $this->authorizeCampaignList($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $html = $request->isMethod('post')
            ? (string) $request->validate(['html' => ['required', 'string', 'max:2000000']])['html']
            : (string) $campaign->content_html;

        if (trim($html) === '') {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
        }

        return $pdf->download(
            $html,
            $pdf->filenameFor($campaign->name ?: 'campaign-'.$campaign->id),
        );
    }

    /** Eligible recipient count for the Review step (active/subscribed/suppression-aware). */
    public function audienceCount(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignList($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        return response()->json([
            'recipients'     => CampaignAudience::count($campaign),
            'audience_type'  => $campaign->audience_type,
        ]);
    }

    public function schedule(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignSend($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($this->isTestMode || $campaign->is_test) {
            return response()->json(['message' => 'Test emails cannot be scheduled'], 422);
        }

        $rules = [
            'scheduled_at'         => 'required|date',
            'timezone'             => 'required|timezone',
            'optimize_send_time'   => 'sometimes|boolean',
        ];
        if ($campaign->isSendTimeAb()) {
            $rules['scheduled_at_b'] = 'required|date';
        }

        $validator = Validator::make($request->all(), $rules);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
        }

        $optimize = $request->has('optimize_send_time')
            ? (bool) $request->boolean('optimize_send_time')
            : (bool) $campaign->optimize_send_time;

        if ($optimize && $campaign->isSendTimeAb()) {
            return response()->json([
                'message' => 'Send-time optimization cannot be combined with send-time A/B testing.',
            ], 422);
        }

        $when = Carbon::parse($request->scheduled_at, $request->timezone)->utc();

        if (! $when->isFuture()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors'  => ['scheduled_at' => ['The scheduled time must be in the future.']],
            ], 422);
        }

        $whenB = null;
        if ($campaign->isSendTimeAb()) {
            $whenB = Carbon::parse($request->scheduled_at_b, $request->timezone)->utc();
            if (! $whenB->greaterThan($when)) {
                return response()->json([
                    'message' => 'Validation failed',
                    'errors'  => ['scheduled_at_b' => ['Time B must be after Time A.']],
                ], 422);
            }
        }

        $campaign->update([
            'status'              => 'scheduled',
            'scheduled_at'        => $when,
            'scheduled_at_b'      => $whenB,
            'timezone'            => $request->timezone,
            'optimize_send_time'  => $optimize,
        ]);

        return response()->json(['message' => 'Campaign scheduled successfully', 'campaign' => $campaign->fresh()]);
    }

    public function engagement(Request $request, Workspace $workspace, Campaign $campaign, CampaignEngagementService $engagement): JsonResponse
    {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        return response()->json($engagement->engagement($campaign, ReportPeriod::fromRequest($request)));
    }

    public function engagementMerge(Request $request, Workspace $workspace, CampaignEngagementService $engagement): JsonResponse
    {
        $this->authorizeCampaignReports($workspace);

        try {
            $campaigns = $this->resolveMergeCampaigns($request, $workspace);
            return response()->json($engagement->engagementForCampaigns($campaigns));
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    public function engagementPeriod(Request $request, Workspace $workspace, CampaignEngagementService $engagement): JsonResponse
    {
        $this->authorizeCampaignReports($workspace);

        $period = ReportPeriod::fromRequest($request);
        if (! $period->isBounded()) {
            return response()->json(['message' => 'Choose a start date, an end date, or both.'], 422);
        }

        $campaigns = $this->campaignsSentInPeriod($workspace, $period);

        return response()->json($engagement->engagementForPeriod($campaigns, $period));
    }

    public function engagementPeriodPdf(
        Request $request,
        Workspace $workspace,
        CampaignEngagementService $engagement,
        EngagementReportPdfService $pdf,
    ): Response|JsonResponse {
        $this->authorizeCampaignReports($workspace);

        $period = ReportPeriod::fromRequest($request);
        if (! $period->isBounded()) {
            return response()->json(['message' => 'Choose a start date, an end date, or both.'], 422);
        }

        $campaigns = $this->campaignsSentInPeriod($workspace, $period);
        $data = $engagement->engagementForPeriod($campaigns, $period);
        $label = $period->label() ?: 'date range';
        $noun = $this->isTestMode ? 'test emails' : 'campaigns';
        $count = $campaigns->count();
        $title = "Date-range report ({$count} {$noun}) — {$label}";

        return $pdf->download(
            $data,
            $title,
            $pdf->filenameFor('date-range-'.$count.'-'.$noun),
        );
    }

    public function engagementPdf(
        Request $request,
        Workspace $workspace,
        Campaign $campaign,
        CampaignEngagementService $engagement,
        EngagementReportPdfService $pdf,
    ): Response {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $period = ReportPeriod::fromRequest($request);
        $data = $engagement->engagement($campaign, $period);

        return $pdf->download(
            $data,
            $campaign->name.' — Engagement report',
            $pdf->filenameFor($campaign->name),
        );
    }

    public function engagementMergePdf(
        Request $request,
        Workspace $workspace,
        CampaignEngagementService $engagement,
        EngagementReportPdfService $pdf,
    ): Response|JsonResponse {
        $this->authorizeCampaignReports($workspace);

        try {
            $campaigns = $this->resolveMergeCampaigns($request, $workspace);
            $data = $engagement->engagementForCampaigns($campaigns);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $count = $campaigns->count();
        $title = "Merged report ({$count} campaigns)";

        return $pdf->download(
            $data,
            $title,
            $pdf->filenameFor('merged-'.$count.'-campaigns'),
        );
    }

    public function engagementExport(Request $request, Workspace $workspace, Campaign $campaign, CampaignEngagementService $engagement): StreamedResponse
    {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $validated = $request->validate(array_merge(ReportPeriod::rules(), [
            'type'     => 'required|in:opens,clicks,unsubscribes,spam_reports,failed,bounced',
            'link_url' => 'nullable|string|max:2048',
        ]));

        $type    = $validated['type'];
        $linkUrl = $validated['link_url'] ?? null;
        $period  = ReportPeriod::parse($validated['from'] ?? null, $validated['to'] ?? null);

        $filename = $engagement->exportFilename($campaign, $type, $linkUrl);

        return response()->streamDownload(
            function () use ($engagement, $campaign, $type, $linkUrl, $period) {
                $handle = fopen('php://output', 'w');
                if ($handle === false) {
                    return;
                }
                $engagement->streamExport($campaign, $type, $handle, $linkUrl, $period);
                fclose($handle);
            },
            $filename,
            ['Content-Type' => 'text/csv; charset=UTF-8'],
        );
    }

    public function engagementRecipients(
        Request $request,
        Workspace $workspace,
        Campaign $campaign,
        CampaignEngagementService $engagement,
    ): JsonResponse {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $validated = $request->validate(array_merge(ReportPeriod::rules(), [
            'type'     => 'required|in:opens,clicks,unsubscribes,spam_reports,failed,bounced',
            'link_url' => 'nullable|string|max:2048',
            'page'     => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:200',
        ]));

        return response()->json($engagement->recipients(
            $campaign,
            $validated['type'],
            (int) ($validated['page'] ?? 1),
            (int) ($validated['per_page'] ?? 50),
            $validated['link_url'] ?? null,
            ReportPeriod::parse($validated['from'] ?? null, $validated['to'] ?? null),
        ));
    }

    public function engagementDeliveryProblems(
        Request $request,
        Workspace $workspace,
        Campaign $campaign,
        CampaignEngagementService $engagement,
    ): JsonResponse {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $validated = $request->validate(array_merge(ReportPeriod::rules(), [
            'type'     => 'required|in:failed,bounced',
            'page'     => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:200',
        ]));

        return response()->json($engagement->deliveryProblems(
            $campaign,
            $validated['type'],
            (int) ($validated['page'] ?? 1),
            (int) ($validated['per_page'] ?? 50),
            ReportPeriod::parse($validated['from'] ?? null, $validated['to'] ?? null),
        ));
    }

    /**
     * @return \Illuminate\Support\Collection<int, Campaign>
     */
    private function resolveMergeCampaigns(Request $request, Workspace $workspace): \Illuminate\Support\Collection
    {
        if ($this->isTestMode) {
            throw new InvalidArgumentException('Test emails cannot be merged.');
        }

        $validated = $request->validate([
            'campaign_ids'   => 'required|array|min:2|max:50',
            'campaign_ids.*' => 'integer',
        ]);

        $ids = array_values(array_unique(array_map('intval', $validated['campaign_ids'])));

        $campaigns = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->where('is_test', false)
            ->whereIn('id', $ids)
            ->get();

        if ($campaigns->count() !== count($ids)) {
            throw new InvalidArgumentException('One or more campaigns were not found.');
        }

        // Preserve request order for stable PDF / UI listing.
        $byId = $campaigns->keyBy('id');

        return collect($ids)->map(fn (int $id) => $byId->get($id))->filter();
    }

    /**
     * @return \Illuminate\Support\Collection<int, Campaign>
     */
    private function campaignsSentInPeriod(Workspace $workspace, ReportPeriod $period): \Illuminate\Support\Collection
    {
        $query = $workspace->campaigns()
            ->when($this->isTestMode, fn ($q) => $q->tests(), fn ($q) => $q->regular())
            ->where(function ($q) {
                $q->where('status', 'sent')
                    ->orWhere(function ($q) {
                        $q->where('status', 'sending')->where('sent_count', '>', 0);
                    });
            })
            ->whereNotNull('sent_at');
        $period->constrainColumn($query, 'sent_at');

        return $query->orderByDesc('sent_at')->limit(100)->get();
    }

    public function duplicate(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignWrite($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $copy = $this->replicateCampaign($campaign, $campaign->name . ' (Copy)');

        return response()->json($copy, 201);
    }

    public function relaunch(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignSend($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($this->isTestMode || $campaign->is_test) {
            return response()->json(['message' => 'Test emails cannot be relaunched'], 422);
        }

        if ($campaign->isSendTimeAb()) {
            return response()->json([
                'message' => 'Send-time A/B campaigns cannot be relaunched immediately. Duplicate the campaign and schedule two send times.',
            ], 422);
        }

        if ($campaign->status !== 'sent') {
            return response()->json(['message' => 'Only sent campaigns can be relaunched'], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content.'], 422);
        }

        $engagement = data_get($request->input('audience_filter'), 'engagement');
        $nonOpeners = $engagement === 'not_opened';

        $copy = $this->replicateCampaign(
            $campaign,
            $nonOpeners
                ? $campaign->name . ' (Non-openers relaunch)'
                : $campaign->name . ' (Relaunch)'
        );

        if ($nonOpeners) {
            $copy->update([
                'audience_type'       => 'rules',
                'audience_tag_ids'    => [],
                'audience_segment_id' => null,
                'audience_rules'      => SegmentRuleEvaluator::nonOpenersRules((int) $campaign->id),
            ]);
            $copy->refresh();
        }

        $recipientError = $this->noRecipientsError($copy, $campaign);
        if ($recipientError) {
            $copy->delete();
            return $recipientError;
        }

        $sesError = $this->sesVerificationErrorForSend($workspace, $copy);
        if ($sesError) {
            $copy->delete();
            return $sesError;
        }

        $limitError = $this->planLimitErrorForSend($workspace, $copy);
        if ($limitError) {
            $copy->delete();
            return $limitError;
        }

        $recipients = CampaignAudience::count($copy);
        $copy->update([
            'scheduled_at'       => null,
            'sending_started_at' => now(),
        ]);
        SendBlast::dispatch($copy);

        return response()->json([
            'message'    => $nonOpeners
                ? 'Non-openers relaunch queued for sending'
                : 'Campaign relaunched and queued for sending',
            'recipients' => $recipients,
            'campaign'   => $copy->fresh(),
        ], 201);
    }

    public function nonOpenersCount(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeCampaignReports($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($this->isTestMode || $campaign->is_test) {
            return response()->json(['message' => 'Test emails have no non-openers count'], 422);
        }

        if ($campaign->status !== 'sent') {
            return response()->json(['message' => 'Only sent campaigns have a non-openers count'], 422);
        }

        $probe = new Campaign([
            'workspace_id'        => $workspace->id,
            'audience_type'       => 'rules',
            'audience_tag_ids'    => [],
            'audience_segment_id' => null,
            'audience_rules'      => SegmentRuleEvaluator::nonOpenersRules((int) $campaign->id),
        ]);

        return response()->json([
            'recipients' => CampaignAudience::count($probe),
        ]);
    }

    private function replicateCampaign(Campaign $campaign, string $name): Campaign
    {
        $copy = $campaign->replicate();
        $copy->name             = $name;
        $copy->is_test          = $campaign->is_test;
        $copy->status           = 'draft';
        $copy->failure_reason   = null;
        $copy->scheduled_at        = null;
        $copy->scheduled_at_b      = null;
        $copy->sent_at             = null;
        $copy->sending_started_at  = null;
        $copy->total_recipients    = 0;
        $copy->sent_count       = 0;
        $copy->failed_count     = 0;
        $copy->user_id          = auth()->id();
        $copy->save();

        return $copy;
    }

    private function previewContact(Workspace $workspace, Campaign $campaign): Contact
    {
        if (CampaignAudience::isEmailAudience($campaign)) {
            $emails = CampaignAudience::emails($campaign);
            $email  = $emails[0] ?? 'preview@example.com';
            $fallback = new Contact([
                'workspace_id' => $workspace->id,
                'email'        => $email,
                'first_name'   => 'Preview',
                'last_name'    => 'Contact',
                'is_active'    => true,
            ]);
            $fallback->id = null;

            return $fallback;
        }

        $contact = CampaignAudience::query($campaign)->first();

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

    private function noRecipientsError(Campaign $campaign, ?Campaign $sourceForMessage = null): ?JsonResponse
    {
        if (CampaignAudience::count($campaign) > 0) {
            return null;
        }

        $messageCampaign = $sourceForMessage ?? $campaign;

        return response()->json([
            'message' => CampaignAudience::zeroRecipientsMessage($messageCampaign),
            'recipients' => 0,
        ], 422);
    }

    private function sesVerificationErrorForSend(Workspace $workspace, Campaign $campaign): ?JsonResponse
    {
        if (!WorkspaceSending::canSendCampaigns($workspace)) {
            return WorkspaceSending::sesNotVerifiedError($workspace);
        }

        return WorkspaceSending::fromEmailError($workspace, $campaign->from_email);
    }

    private function planLimitErrorForSend(Workspace $workspace, Campaign $campaign): ?JsonResponse
    {
        $info = CampaignSendGuard::monthlyLimitInfo($workspace, $campaign);
        if ($info === null) {
            return null;
        }

        $noun = $this->isTestMode ? 'test email' : 'campaign';
        $reason = $info['reason'] ?? 'monthly_limit';

        $message = match ($reason) {
            'payg_spend_cap' => "Sending this {$noun} would exceed your PAYG spend cap. You have used {$info['used']} of {$info['limit']} included emails; raise your spend cap or wait for the next billing period.",
            'payg_billing_hold' => "Email overage billing failed previously, so further overage sends are on hold. Resolve the unpaid invoice or contact support.",
            default => "Sending this {$noun} would exceed your monthly email limit ({$info['limit']}) on the {$info['plan_name']} plan. You have {$info['remaining']} email(s) left and this {$noun} would send to {$info['audience']} recipient(s). Upgrade your plan or enable Pay-As-You-Go to send more.",
        };

        return response()->json([
            'message' => $message,
            'limit_reached' => 'emails_per_month',
            'reason' => $reason,
            'used' => $info['used'],
            'limit' => $info['limit'],
            'audience' => $info['audience'],
        ], 402);
    }

    private function authorizeCampaignList(Workspace $workspace): void
    {
        if ($this->isTestMode) {
            $this->authorizeWorkspace($workspace, 'test_emails.read');
            return;
        }
        $this->authorizeWorkspace($workspace, 'campaigns.read');
    }

    private function authorizeCampaignWrite(Workspace $workspace): void
    {
        if ($this->isTestMode) {
            $this->authorizeWorkspace($workspace, 'test_emails.write');
            return;
        }
        $this->authorizeWorkspace($workspace, 'campaigns.write');
    }

    private function authorizeCampaignDelete(Workspace $workspace): void
    {
        if ($this->isTestMode) {
            $this->authorizeWorkspace($workspace, 'test_emails.delete');
            return;
        }
        $this->authorizeWorkspace($workspace, 'campaigns.delete');
    }

    private function authorizeCampaignSend(Workspace $workspace): void
    {
        if ($this->isTestMode) {
            $this->authorizeWorkspace($workspace, 'test_emails.send');
            return;
        }
        $this->authorizeWorkspace($workspace, 'campaigns.send');
    }

    private function authorizeCampaignReports(Workspace $workspace): void
    {
        $this->authorizeWorkspace($workspace, 'reports.read');
    }

    private function authorizeCampaign(Workspace $workspace, Campaign $campaign): void
    {
        if ($campaign->workspace_id !== $workspace->id) {
            abort(404, 'Campaign not found');
        }

        if ((bool) $campaign->is_test !== $this->isTestMode) {
            abort(404, 'Campaign not found');
        }
    }
}
