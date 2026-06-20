<?php

namespace App\Http\Controllers;

use App\Jobs\SendCampaign;
use App\Mail\CampaignMail;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\Workspace;
use App\Support\CampaignAudience;
use App\Support\PlanLimits;
use App\Support\EmailHtml;
use App\Support\WorkspaceSending;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;

class CampaignController extends Controller
{
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $campaigns = $workspace->campaigns()
            ->orderBy('created_at', 'desc')
            ->paginate($request->get('per_page', 25));

        return response()->json($campaigns);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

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
            'user_id'    => auth()->id(),
            'name'       => $request->name,
            'subject'    => $request->subject,
            'from_name'  => $request->from_name,
            'from_email' => $request->from_email,
            'reply_to'   => $request->reply_to,
            'status'     => 'draft',
        ]);

        return response()->json($campaign, 201);
    }

    public function show(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        return response()->json($campaign);
    }

    public function update(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (in_array($campaign->status, ['sending', 'sent'])) {
            return response()->json(['message' => 'Cannot edit a campaign that has already been sent'], 422);
        }

        $validator = Validator::make($request->all(), [
            'name'              => 'sometimes|string|max:255',
            'subject'           => 'sometimes|string|max:255',
            'from_name'         => 'sometimes|string|max:255',
            'from_email'        => 'sometimes|email|max:255',
            'reply_to'          => 'nullable|email|max:255',
            'content_html'      => 'nullable|string',
            'content_json'      => 'nullable|array',
            'audience_type'     => 'sometimes|in:all,tags',
            'audience_tag_ids'  => 'nullable|array',
            'audience_tag_ids.*'=> 'exists:contact_tags,id',
            'scheduled_at'      => 'nullable|date|after:now',
        ]);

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
            'name', 'subject', 'from_name', 'from_email', 'reply_to',
            'content_html', 'content_json', 'audience_type', 'audience_tag_ids', 'scheduled_at',
        ]);

        if (!empty($data['content_html'])) {
            $data['content_html'] = EmailHtml::hostImagesInHtml($data['content_html'], $workspace->id);
        }

        $campaign->update($data);

        return response()->json($campaign->fresh());
    }

    public function destroy(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($campaign->status === 'sending') {
            return response()->json(['message' => 'Cannot delete a campaign that is currently sending'], 422);
        }

        $campaign->delete();

        return response()->json(['message' => 'Campaign deleted successfully']);
    }

    public function bulkDestroy(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $validator = Validator::make($request->all(), [
            'campaign_ids'   => 'required|array|min:1',
            'campaign_ids.*' => 'integer',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $ids = array_values(array_unique(array_map('intval', $request->campaign_ids)));

        $sendingIds = $workspace->campaigns()
            ->whereIn('id', $ids)
            ->where('status', 'sending')
            ->pluck('id')
            ->all();

        $deletableIds = array_values(array_diff($ids, $sendingIds));

        if ($deletableIds === []) {
            return response()->json(['message' => 'Cannot delete campaigns that are currently sending'], 422);
        }

        $deleted = $workspace->campaigns()->whereIn('id', $deletableIds)->delete();

        $message = "Deleted {$deleted} campaign" . ($deleted === 1 ? '' : 's') . ' successfully';
        if (count($sendingIds) > 0) {
            $message .= '; ' . count($sendingIds) . ' skipped (currently sending)';
        }

        return response()->json([
            'message'  => $message,
            'deleted'  => $deleted,
            'skipped'  => count($sendingIds),
        ]);
    }

    public function send(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (!in_array($campaign->status, ['draft', 'scheduled'])) {
            return response()->json(['message' => 'Campaign cannot be sent in its current status'], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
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

        if (!empty($campaign->content_html)) {
            $campaign->update([
                'content_html' => EmailHtml::hostImagesInHtml($campaign->content_html, $workspace->id),
            ]);
            $campaign->refresh();
        }

        $recipients = CampaignAudience::count($campaign);
        $campaign->update(['scheduled_at' => null]);
        SendCampaign::dispatch($campaign);

        return response()->json([
            'message'    => 'Campaign queued for sending',
            'recipients' => $recipients,
        ]);
    }

    /**
     * Render the email HTML as it would be sent (for debugging).
     */
    public function previewHtml(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
        }

        $contact = $this->previewContact($workspace, $campaign);
        $html    = CampaignMail::renderForContact($campaign, $contact);

        return response()->json([
            'html'           => $html,
            'subject'        => $campaign->subject,
            'preview_contact' => [
                'id'         => $contact->id,
                'email'      => $contact->email,
                'first_name' => $contact->first_name,
                'last_name'  => $contact->last_name,
            ],
        ]);
    }

    public function schedule(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $validator = Validator::make($request->all(), [
            'scheduled_at' => 'required|date|after:now',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content. Please design your email first.'], 422);
        }

        $campaign->update([
            'status'       => 'scheduled',
            'scheduled_at' => $request->scheduled_at,
        ]);

        return response()->json(['message' => 'Campaign scheduled successfully', 'campaign' => $campaign->fresh()]);
    }

    public function engagement(Request $request, Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $base = EmailEngagementEvent::where('campaign_id', $campaign->id);
        $sends = EmailSend::where('campaign_id', $campaign->id);

        $bounced   = (clone $sends)->where('status', 'bounced')->count();
        $complained = (clone $sends)->where('status', 'complained')->count();
        $failed    = (clone $sends)->where('status', 'failed')->count();
        $delivered = (clone $sends)->where('status', 'sent')->count();
        $attempted = $bounced + $complained + $failed + $delivered;

        $summary = [
            'opens'         => (clone $base)->where('event_type', 'open')->count(),
            'unique_opens'  => (clone $base)->where('event_type', 'open')->distinct('email')->count('email'),
            'clicks'        => (clone $base)->where('event_type', 'click')->count(),
            'unique_clicks' => (clone $base)->where('event_type', 'click')->distinct('email')->count('email'),
            'spam_reports'  => (clone $base)->where('event_type', 'spam_report')->count(),
            'unsubscribes'  => (clone $base)->where('event_type', 'unsubscribe')->count(),
            'sent'          => $campaign->sent_count,
            'recipients'    => $campaign->total_recipients,
            'bounced'       => $bounced,
            'complained'    => $complained,
            'failed'        => $failed,
            'delivered'     => $delivered,
            'bounce_rate'   => $attempted > 0 ? round(100 * $bounced / $attempted, 2) : 0,
            'complaint_rate'=> $attempted > 0 ? round(100 * $complained / $attempted, 3) : 0,
        ];

        $events = (clone $base)
            ->orderByDesc('occurred_at')
            ->paginate($request->integer('per_page', 50));

        return response()->json([
            'summary' => $summary,
            'events'  => $events,
        ]);
    }

    public function duplicate(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        $copy = $this->replicateCampaign($campaign, $campaign->name . ' (Copy)');

        return response()->json($copy, 201);
    }

    public function relaunch(Workspace $workspace, Campaign $campaign): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeCampaign($workspace, $campaign);

        if ($campaign->status !== 'sent') {
            return response()->json(['message' => 'Only sent campaigns can be relaunched'], 422);
        }

        if (empty($campaign->content_html)) {
            return response()->json(['message' => 'Campaign has no content.'], 422);
        }

        $copy = $this->replicateCampaign($campaign, $campaign->name . ' (Relaunch)');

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
        $copy->update(['scheduled_at' => null]);
        SendCampaign::dispatch($copy);

        return response()->json([
            'message'    => 'Campaign relaunched and queued for sending',
            'recipients' => $recipients,
            'campaign'   => $copy->fresh(),
        ], 201);
    }

    private function replicateCampaign(Campaign $campaign, string $name): Campaign
    {
        $copy = $campaign->replicate();
        $copy->name             = $name;
        $copy->status           = 'draft';
        $copy->scheduled_at     = null;
        $copy->sent_at          = null;
        $copy->total_recipients = 0;
        $copy->sent_count       = 0;
        $copy->failed_count     = 0;
        $copy->user_id          = auth()->id();
        $copy->save();

        return $copy;
    }

    private function previewContact(Workspace $workspace, Campaign $campaign): Contact
    {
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
        $owner = $workspace->owner;
        if (!$owner) {
            return null;
        }

        $limits = PlanLimits::for($owner);
        $used = PlanLimits::emailsUsedThisMonth($owner);
        $audience = PlanLimits::recipientsForCampaign($campaign);
        $monthlyLimit = $limits['emails_per_month_limit'];
        if ($monthlyLimit !== null && ($used + $audience) > $monthlyLimit) {
            $remaining = max(0, $monthlyLimit - $used);
            return response()->json([
                'message' => "Sending this campaign would exceed your monthly email limit ({$monthlyLimit}) on the {$limits['plan_name']} plan. You have {$remaining} email(s) left and this campaign would send to {$audience} contacts. Upgrade your plan to send more.",
                'limit_reached' => 'emails_per_month',
                'used' => $used,
                'limit' => $monthlyLimit,
                'audience' => $audience,
            ], 402);
        }

        return null;
    }

    private function authorizeCampaign(Workspace $workspace, Campaign $campaign): void
    {
        if ($campaign->workspace_id !== $workspace->id) {
            abort(404, 'Campaign not found');
        }
    }

    private function authorizeWorkspaceAccess(Workspace $workspace): void
    {
        $user = auth()->user();
        if ($workspace->owner_id !== $user->id &&
            !$workspace->users()->where('user_id', $user->id)->exists()) {
            abort(403, 'Unauthorized access to workspace');
        }
    }
}
