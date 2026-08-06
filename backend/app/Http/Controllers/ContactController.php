<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\EmailSuppression;
use App\Models\Workspace;
use App\Services\ContactTaggingService;
use App\Support\ContactReactivationGuard;
use App\Support\PlanLimits;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ContactController extends Controller
{
    public function __construct(
        private ContactTaggingService $tagging,
    ) {}

    /**
     * Display a listing of contacts for a workspace.
     */
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.read');

        $query = $workspace->contacts()->with('tags');

        // Search functionality
        if ($request->has('search') && !empty($request->search)) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('email', 'like', "%{$search}%")
                  ->orWhere('first_name', 'like', "%{$search}%")
                  ->orWhere('last_name', 'like', "%{$search}%")
                  ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        // Filter by tags
        if ($request->has('tags') && !empty($request->tags)) {
            $tagIds = explode(',', $request->tags);
            $query->whereHas('tags', function ($q) use ($tagIds) {
                $q->whereIn('contact_tags.id', $tagIds);
            });
        }

        // Filter by status
        if ($request->has('status')) {
            switch ($request->status) {
                case 'active':
                    $query->where('is_active', true);
                    break;
                case 'inactive':
                    $query->where('is_active', false);
                    break;
                case 'subscribed':
                    $query->whereNotNull('subscribed_at')->whereNull('unsubscribed_at');
                    break;
                case 'unsubscribed':
                    $query->whereNotNull('unsubscribed_at');
                    break;
            }
        }

        $contacts = $query->orderBy('created_at', 'desc')
                          ->paginate($request->get('per_page', 25));

        ContactReactivationGuard::attachReactivationMetaToCollection($contacts->getCollection());

        return response()->json($contacts);
    }

    /**
     * Store a newly created contact.
     */
    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        $owner = $workspace->owner;
        if ($owner) {
            $limits = PlanLimits::for($owner);
            $used = PlanLimits::contactsUsed($owner);
            if ($limits['contacts_limit'] !== null && $used >= $limits['contacts_limit']) {
                return response()->json([
                    'message' => "You've reached the {$limits['contacts_limit']} contact limit on your {$limits['plan_name']} plan. Upgrade to add more.",
                    'limit_reached' => 'contacts',
                    'used' => $used,
                    'limit' => $limits['contacts_limit'],
                ], 402);
            }
        }

        $validator = Validator::make($request->all(), [
            'email' => [
                'required',
                'email',
                Rule::unique('contacts')->where('workspace_id', $workspace->id)
            ],
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'date_of_birth' => 'nullable|date|before:today',
            'notes' => 'nullable|string|max:1000',
            'custom_fields' => 'nullable|array',
            'tag_ids' => 'nullable|array',
            'tag_ids.*' => 'exists:contact_tags,id',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        $contact = $workspace->contacts()->create([
            'email' => $request->email,
            'first_name' => $request->first_name,
            'last_name' => $request->last_name,
            'phone' => $request->phone,
            'date_of_birth' => $request->date_of_birth,
            'notes' => $request->notes,
            'custom_fields' => $request->custom_fields,
            'subscribed_at' => now(),
            'is_active' => true,
        ]);

        if ($request->has('tag_ids') && !empty($request->tag_ids)) {
            $this->tagging->attach($contact, $request->tag_ids);
        }

        $contact->load('tags');
        ContactReactivationGuard::attachReactivationMeta($contact);

        return response()->json($contact, 201);
    }

    /**
     * Display the specified contact.
     */
    public function show(Workspace $workspace, Contact $contact): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.read');

        if ($contact->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Contact not found'], 404);
        }

        $contact->load('tags');
        ContactReactivationGuard::attachReactivationMeta($contact);

        return response()->json($contact);
    }

    /**
     * Update the specified contact.
     */
    public function update(Request $request, Workspace $workspace, Contact $contact): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        if ($contact->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Contact not found'], 404);
        }

        $validator = Validator::make($request->all(), [
            'email' => [
                'sometimes',
                'email',
                Rule::unique('contacts')->where('workspace_id', $workspace->id)->ignore($contact->id)
            ],
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'date_of_birth' => 'nullable|date|before:today',
            'notes' => 'nullable|string|max:1000',
            'custom_fields' => 'nullable|array',
            'is_active' => 'boolean',
            'tag_ids' => 'nullable|array',
            'tag_ids.*' => 'exists:contact_tags,id',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        if ($request->has('is_active')
            && $request->boolean('is_active') === true
            && ! $contact->is_active
            && ContactReactivationGuard::isBlocked($contact)
        ) {
            return response()->json([
                'message' => ContactReactivationGuard::userMessage(ContactReactivationGuard::reason($contact)),
            ], 422);
        }

        $contact->update($request->only([
            'email', 'first_name', 'last_name', 'phone', 'date_of_birth',
            'notes', 'custom_fields', 'is_active'
        ]));

        if ($request->has('tag_ids')) {
            $this->tagging->sync($contact, $request->tag_ids ?? []);
        }

        $contact->load('tags');
        ContactReactivationGuard::attachReactivationMeta($contact);

        return response()->json($contact);
    }

    /**
     * Remove the specified contact.
     */
    public function destroy(Workspace $workspace, Contact $contact): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.delete');

        if ($contact->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Contact not found'], 404);
        }

        $contact->delete();

        return response()->json(['message' => 'Contact deleted successfully']);
    }

    /**
     * Bulk delete contacts.
     */
    public function bulkDelete(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.delete');

        $validator = Validator::make($request->all(), [
            'contact_ids' => 'required|array|min:1',
            'contact_ids.*' => 'integer',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        $deletedCount = $workspace->contacts()
            ->whereIn('id', $request->contact_ids)
            ->delete();

        return response()->json([
            'message' => "Deleted {$deletedCount} contacts successfully"
        ]);
    }

    /**
     * Bulk add/remove tags from contacts.
     */
    public function bulkTag(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        $validator = Validator::make($request->all(), [
            'contact_ids'   => 'required|array|min:1',
            'contact_ids.*' => 'integer',
            'tag_ids'       => 'required|array|min:1',
            'tag_ids.*'     => 'integer',
            'action'        => 'required|in:add,remove',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $contacts = $workspace->contacts()->whereIn('id', $request->contact_ids)->get();

        foreach ($contacts as $contact) {
            if ($request->action === 'add') {
                $this->tagging->attach($contact, $request->tag_ids);
            } else {
                $this->tagging->detach($contact, $request->tag_ids);
            }
        }

        return response()->json(['message' => "Tags updated for {$contacts->count()} contacts"]);
    }

    /**
     * Bulk change contact status.
     */
    public function bulkStatus(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        $validator = Validator::make($request->all(), [
            'contact_ids'   => 'required|array|min:1',
            'contact_ids.*' => 'integer',
            'is_active'     => 'required|boolean',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if (! $request->boolean('is_active')) {
            $updated = $workspace->contacts()
                ->whereIn('id', $request->contact_ids)
                ->update(['is_active' => false]);

            return response()->json([
                'message' => "Updated status for {$updated} contacts",
                'updated' => $updated,
                'skipped' => 0,
                'skipped_contacts' => [],
            ]);
        }

        $contacts = $workspace->contacts()->whereIn('id', $request->contact_ids)->get();
        $suppressionMap = ContactReactivationGuard::suppressionMapForContacts($contacts);
        $skippedContacts = [];
        $updated = 0;

        foreach ($contacts as $contact) {
            $email = EmailSuppression::normalizeEmail($contact->email);
            if (isset($suppressionMap[$email])) {
                $skippedContacts[] = [
                    'id'     => $contact->id,
                    'email'  => $contact->email,
                    'reason' => $suppressionMap[$email],
                ];
                continue;
            }

            if (! $contact->is_active) {
                $contact->update(['is_active' => true]);
                $updated++;
            }
        }

        $skipped = count($skippedContacts);
        $message = $skipped > 0
            ? "Updated status for {$updated} contacts ({$skipped} skipped — suppressed)"
            : "Updated status for {$updated} contacts";

        return response()->json([
            'message' => $message,
            'updated' => $updated,
            'skipped' => $skipped,
            'skipped_contacts' => $skippedContacts,
        ]);
    }

    /**
     * Bulk move contacts to another workspace.
     */
    public function bulkMove(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        $validator = Validator::make($request->all(), [
            'contact_ids'          => 'required|array|min:1',
            'contact_ids.*'        => 'integer',
            'target_workspace_id'  => 'required|exists:workspaces,id',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $target = Workspace::findOrFail($request->target_workspace_id);
        $this->authorizeWorkspace($target, 'contacts.write');

        if ($target->id === $workspace->id) {
            return response()->json(['message' => 'Target workspace must be different from the current workspace'], 422);
        }

        $contacts = $workspace->contacts()->whereIn('id', $request->contact_ids)->get();

        foreach ($contacts as $contact) {
            $contact->tags()->detach();
            $contact->update(['workspace_id' => $target->id]);
        }

        return response()->json(['message' => "Moved {$contacts->count()} contacts to {$target->name}"]);
    }

    /**
     * Unsubscribe a contact.
     */
    public function unsubscribe(Workspace $workspace, Contact $contact): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        if ($contact->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Contact not found'], 404);
        }

        $contact->update([
            'unsubscribed_at' => now(),
            'is_active' => false,
        ]);

        EmailSuppression::suppress($contact->email, 'manual', 'admin_unsubscribe');

        ContactReactivationGuard::attachReactivationMeta($contact);

        return response()->json([
            'message' => 'Contact unsubscribed successfully',
            'contact' => $contact,
        ]);
    }
}