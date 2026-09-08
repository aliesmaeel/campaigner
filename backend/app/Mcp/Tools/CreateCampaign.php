<?php

namespace App\Mcp\Tools;

use App\Mcp\Concerns\ResolvesWorkspace;
use App\Support\EmailHtml;
use App\Support\WorkspaceSending;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('create_campaign')]
#[IsIdempotent(false)]
#[Description('Create a draft email campaign addressed to all subscribed contacts in the workspace. Nothing is sent. Optionally include the email HTML; otherwise the user designs it in the app before sending. from_email must be on the workspace\'s verified sending domain.')]
class CreateCampaign extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'name' => $schema->string()->description('Internal campaign name.')->required(),
            'subject' => $schema->string()->description('Email subject line.')->required(),
            'from_name' => $schema->string()->required(),
            'from_email' => $schema->string()->description('Sender address on the verified sending domain.')->required(),
            'reply_to' => $schema->string(),
            'content_html' => $schema->string()->description('Full HTML body of the email. Omit to design it in the app.'),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'campaigns.write');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        $data = $request->validate([
            'name' => 'required|string|max:255',
            'subject' => 'required|string|max:255',
            'from_name' => 'required|string|max:255',
            'from_email' => 'required|email|max:255',
            'reply_to' => 'nullable|email|max:255',
            'content_html' => 'nullable|string',
        ]);

        $fromEmailError = WorkspaceSending::fromEmailError($workspace, $data['from_email']);
        if ($fromEmailError) {
            return $this->errorFromJson($fromEmailError);
        }

        $attributes = [
            'user_id' => $request->user()?->getAuthIdentifier(),
            'is_test' => false,
            'name' => $data['name'],
            'subject' => $data['subject'],
            'from_name' => $data['from_name'],
            'from_email' => $data['from_email'],
            'reply_to' => $data['reply_to'] ?? null,
            'status' => 'draft',
            'audience_type' => 'all',
        ];

        if (! empty($data['content_html'])) {
            // Same treatment as CampaignController::update — images get rehosted.
            $attributes['content_html'] = EmailHtml::hostImagesInHtml($data['content_html'], $workspace->id);
        }

        $campaign = $workspace->campaigns()->create($attributes);

        return Response::json([
            'campaign' => ListCampaigns::summarize($campaign),
            'next_step' => empty($attributes['content_html'])
                ? 'The campaign has no content yet. The user must design it in SwiftCampaign before it can be sent.'
                : 'Ready to send with send_campaign once the user confirms.',
        ]);
    }
}
