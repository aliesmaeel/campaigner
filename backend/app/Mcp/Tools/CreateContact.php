<?php

namespace App\Mcp\Tools;

use App\Mcp\Concerns\ResolvesWorkspace;
use App\Services\ContactTaggingService;
use App\Support\PlanLimits;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('create_contact')]
#[IsIdempotent(false)]
#[Description('Add a subscribed contact to a workspace. Fails if the email already exists in that workspace or the plan\'s contact limit is reached. Tags are matched by name and created if missing.')]
class CreateContact extends Tool
{
    use ResolvesWorkspace;

    public function __construct(private ContactTaggingService $tagging) {}

    public function schema(JsonSchema $schema): array
    {
        return [
            'workspace_id' => $schema->integer()->description('Workspace id from list_workspaces.')->required(),
            'email' => $schema->string()->description('Contact email address.')->required(),
            'first_name' => $schema->string(),
            'last_name' => $schema->string(),
            'phone' => $schema->string(),
            'notes' => $schema->string()->description('Free-text notes, up to 1000 characters.'),
            'tags' => $schema->array()->items($schema->string())->description('Tag names to attach.'),
        ];
    }

    public function handle(Request $request): Response
    {
        $workspace = $this->resolveWorkspace($request, 'contacts.write');
        if ($workspace instanceof Response) {
            return $workspace;
        }

        // Same plan gate as ContactController::store.
        $owner = $workspace->owner;
        if ($owner) {
            $limits = PlanLimits::for($owner);
            $used = PlanLimits::contactsUsed($owner);
            if ($limits['contacts_limit'] !== null && $used >= $limits['contacts_limit']) {
                return Response::error(
                    "This workspace has reached the {$limits['contacts_limit']} contact limit on the {$limits['plan_name']} plan ({$used} used). The owner needs to upgrade before more contacts can be added."
                );
            }
        }

        $data = $request->validate([
            'email' => ['required', 'email', Rule::unique('contacts')->where('workspace_id', $workspace->id)],
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'notes' => 'nullable|string|max:1000',
            'tags' => 'nullable|array|max:20',
            'tags.*' => 'string|max:255',
        ], [
            'email.unique' => 'A contact with this email already exists in the workspace.',
        ]);

        $contact = $workspace->contacts()->create([
            'email' => $data['email'],
            'first_name' => $data['first_name'] ?? null,
            'last_name' => $data['last_name'] ?? null,
            'phone' => $data['phone'] ?? null,
            'notes' => $data['notes'] ?? null,
            'subscribed_at' => now(),
            'is_active' => true,
        ]);

        if (! empty($data['tags'])) {
            $this->tagging->attachByNames($contact, $workspace->id, $data['tags']);
        }

        $contact->load('tags');

        return Response::json([
            'contact' => [
                'id' => $contact->id,
                'email' => $contact->email,
                'first_name' => $contact->first_name,
                'last_name' => $contact->last_name,
                'tags' => $contact->tags->pluck('name')->values()->all(),
            ],
        ]);
    }
}
