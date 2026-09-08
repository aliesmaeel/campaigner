<?php

namespace App\Mcp\Tools;

use App\Jobs\SendBlast;
use App\Mcp\Concerns\ResolvesWorkspace;
use App\Models\Campaign;
use App\Support\CampaignAudience;
use App\Support\CampaignSendGuard;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('send_campaign')]
#[IsDestructive]
#[IsIdempotent(false)]
#[Description('Send a draft campaign to its audience now. This delivers real email and cannot be undone. Only call it when the user has explicitly asked to send, and pass confirm=true. Fails with a clear reason if the campaign has no content, the sending domain is unverified, there are no recipients, or the plan\'s monthly email limit would be exceeded.')]
class SendCampaign extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'campaign_id' => $schema->integer()->description('Campaign id from list_campaigns.')->required(),
            'confirm' => $schema->boolean()->description('Must be true. Confirms the user asked to send this campaign.')->required(),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'campaigns.send');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        if ($request->get('confirm') !== true) {
            return Response::error('Sending was not confirmed. Ask the user to confirm, then call again with confirm=true.');
        }

        $campaign = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->regular()
            ->find((int) $request->get('campaign_id'));

        if (! $campaign) {
            return Response::error('Campaign not found in this workspace.');
        }

        // The same gates as CampaignController::send, in the same order.
        if (! in_array($campaign->status, ['draft', 'scheduled', 'failed'], true)) {
            return Response::error("Campaign is '{$campaign->status}' and cannot be sent from that state.");
        }

        if (empty($campaign->content_html)) {
            return Response::error('The campaign has no email content. The user must design it in SwiftCampaign first.');
        }

        if ($campaign->isSendTimeAb()) {
            return Response::error('Send-time A/B campaigns must be scheduled with two send times from the app.');
        }

        $reason = CampaignSendGuard::blockReason($workspace, $campaign);
        if ($reason !== null) {
            return Response::error(self::explain($reason, $workspace, $campaign));
        }

        $recipients = CampaignAudience::count($campaign);
        $campaign->update([
            'scheduled_at' => null,
            'scheduled_at_b' => null,
            'optimize_send_time' => (bool) $campaign->optimize_send_time,
            'sending_started_at' => now(),
        ]);
        SendBlast::dispatch($campaign);

        return Response::json([
            'message' => 'Campaign queued for sending.',
            'campaign_id' => $campaign->id,
            'recipients' => $recipients,
        ]);
    }

    private static function explain(string $reason, $workspace, Campaign $campaign): string
    {
        return match ($reason) {
            'ses_not_verified' => 'The workspace cannot send yet: the owner has not verified a sending domain.',
            'from_email_mismatch' => "The from address {$campaign->from_email} is not on the workspace's verified sending domain.",
            'no_recipients' => CampaignAudience::zeroRecipientsMessage($campaign),
            'payg_spend_cap' => 'Sending would exceed the account\'s pay-as-you-go spend cap.',
            'payg_billing_hold' => 'Overage billing previously failed, so further sends are on hold until the invoice is settled.',
            default => self::monthlyLimitMessage($workspace, $campaign),
        };
    }

    private static function monthlyLimitMessage($workspace, Campaign $campaign): string
    {
        $info = CampaignSendGuard::monthlyLimitInfo($workspace, $campaign);
        if ($info === null) {
            return 'Sending is blocked by the plan\'s monthly email limit.';
        }

        return "Sending would exceed the monthly email limit ({$info['limit']}) on the {$info['plan_name']} plan: "
            ."{$info['remaining']} email(s) left, and this campaign has {$info['audience']} recipient(s).";
    }
}
