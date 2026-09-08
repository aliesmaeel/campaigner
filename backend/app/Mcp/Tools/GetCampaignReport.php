<?php

namespace App\Mcp\Tools;

use App\Mcp\Concerns\ResolvesWorkspace;
use App\Models\Campaign;
use App\Services\CampaignEngagementService;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('get_campaign_report')]
#[IsReadOnly]
#[IsIdempotent]
#[Description('Engagement report for one campaign: delivery, opens, clicks, bounces, complaints and unsubscribes, plus the campaign\'s status and counts. Same numbers as the Reports page.')]
class GetCampaignReport extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'campaign_id' => $schema->integer()->description('Campaign id from list_campaigns.')->required(),
        ];
    }

    public function handle(Request $request, CampaignEngagementService $engagement): Response
    {
        $workspace = $this->resolveWorkspace($request, 'reports.read');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        $campaign = Campaign::query()
            ->where('workspace_id', $workspace->id)
            ->regular()
            ->find((int) $request->get('campaign_id'));

        if (! $campaign) {
            return Response::error('Campaign not found in this workspace.');
        }

        return Response::json([
            'campaign' => ListCampaigns::summarize($campaign),
            'report' => $engagement->summary($campaign),
        ]);
    }
}
