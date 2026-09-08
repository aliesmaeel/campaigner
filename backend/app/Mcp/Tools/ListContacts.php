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

#[Name('list_contacts')]
#[IsReadOnly]
#[IsIdempotent]
#[Description('Search and page through the contacts in a workspace. Filter by free-text search (email, name, phone), subscription status, and tag names. Returns at most 100 per page.')]
class ListContacts extends Tool
{
    use ResolvesWorkspace;

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'search' => $schema->string()->description('Matches email, first name, last name or phone.'),
            'status' => $schema->string()
                ->enum(['active', 'inactive', 'subscribed', 'unsubscribed'])
                ->description('Only contacts in this state.'),
            'tags' => $schema->array()->items($schema->string())->description('Only contacts carrying ALL of these tag names.'),
            'page' => $schema->integer()->description('1-based page number.'),
            'per_page' => $schema->integer()->description('Page size, 1-100 (default 25).'),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'contacts.read');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        $data = $request->validate([
            'search' => 'nullable|string|max:255',
            'status' => 'nullable|in:active,inactive,subscribed,unsubscribed',
            'tags' => 'nullable|array|max:20',
            'tags.*' => 'string|max:255',
            'page' => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        // Same filters as ContactController::index so the model sees what the UI sees.
        $query = $workspace->contacts()->with('tags');

        if (! empty($data['search'])) {
            $search = $data['search'];
            $query->where(function ($q) use ($search) {
                $q->where('email', 'like', "%{$search}%")
                    ->orWhere('first_name', 'like', "%{$search}%")
                    ->orWhere('last_name', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        foreach ((array) ($data['tags'] ?? []) as $name) {
            $query->whereHas('tags', fn ($q) => $q->where('contact_tags.name', $name));
        }

        match ($data['status'] ?? null) {
            'active' => $query->where('is_active', true),
            'inactive' => $query->where('is_active', false),
            'subscribed' => $query->subscribed(),
            'unsubscribed' => $query->whereNotNull('unsubscribed_at'),
            default => null,
        };

        $contacts = $query->orderByDesc('created_at')
            ->paginate((int) ($data['per_page'] ?? 25), ['*'], 'page', (int) ($data['page'] ?? 1));

        return Response::json([
            'contacts' => collect($contacts->items())->map(fn ($c) => [
                'id' => $c->id,
                'email' => $c->email,
                'first_name' => $c->first_name,
                'last_name' => $c->last_name,
                'phone' => $c->phone,
                'tags' => $c->tags->pluck('name')->values()->all(),
                'is_active' => (bool) $c->is_active,
                'subscribed' => $c->subscribed_at !== null && $c->unsubscribed_at === null,
                'created_at' => $c->created_at?->toIso8601String(),
            ])->values()->all(),
            'pagination' => [
                'page' => $contacts->currentPage(),
                'per_page' => $contacts->perPage(),
                'total' => $contacts->total(),
                'last_page' => $contacts->lastPage(),
            ],
        ]);
    }
}
