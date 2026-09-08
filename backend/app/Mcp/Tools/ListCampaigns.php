<?php

namespace App\Mcp\Tools;

use App\Mcp\Concerns\ResolvesWorkspace;
use App\Models\Campaign;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list_campaigns')]
#[IsReadOnly]
#[IsIdempotent]
#[Description('List email campaigns in a workspace, newest first, optionally filtered by status (draft, scheduled, sending, sent, failed). Test emails are excluded.')]
class ListCampaigns extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'status' => $schema->string()->enum(['draft', 'scheduled', 'sending', 'sent', 'failed']),
            'page' => $schema->integer()->description('1-based page number.'),
            'per_page' => $schema->integer()->description('Page size, 1-100 (default 25).'),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'campaigns.read');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        $data = $request->validate([
            'status' => 'nullable|in:draft,scheduled,sending,sent,failed',
            'page' => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $campaigns = $workspace->campaigns()
            ->regular()
            ->when($data['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->orderByDesc('created_at')
            ->paginate((int) ($data['per_page'] ?? 25), ['*'], 'page', (int) ($data['page'] ?? 1));

        return Response::json([
            'campaigns' => collect($campaigns->items())->map(fn (Campaign $c) => self::summarize($c))->values()->all(),
            'pagination' => [
                'page' => $campaigns->currentPage(),
                'per_page' => $campaigns->perPage(),
                'total' => $campaigns->total(),
                'last_page' => $campaigns->lastPage(),
            ],
        ]);
    }

    public static function summarize(Campaign $c): array
    {
        return [
            'id' => $c->id,
            'name' => $c->name,
            'subject' => $c->subject,
            'status' => $c->status,
            'from_name' => $c->from_name,
            'from_email' => $c->from_email,
            'audience_type' => $c->audience_type,
            // Sending needs designed content; a draft without it cannot be sent.
            'has_content' => ! empty($c->content_html),
            'scheduled_at' => $c->scheduled_at?->toIso8601String(),
            'sent_at' => $c->sent_at?->toIso8601String(),
            'total_recipients' => (int) $c->total_recipients,
            'sent_count' => (int) $c->sent_count,
            'failed_count' => (int) $c->failed_count,
            'failure_reason' => $c->failure_reason,
            'created_at' => $c->created_at?->toIso8601String(),
        ];
    }
}
