<?php

namespace App\Mcp\Tools;

use App\Mcp\Concerns\ResolvesWorkspace;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list_tags')]
#[IsReadOnly]
#[IsIdempotent]
#[Description('List the contact tags in a workspace with how many contacts carry each. Use the names with list_contacts (tags filter) and create_contact (tags).')]
class ListTags extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'tags.read');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        $tags = $workspace->contactTags()
            ->withCount('contacts')
            ->orderBy('name')
            ->get()
            ->map(fn ($tag) => [
                'id' => $tag->id,
                'name' => $tag->name,
                'contacts_count' => (int) $tag->contacts_count,
            ])
            ->values()
            ->all();

        return Response::json(['tags' => $tags]);
    }
}
