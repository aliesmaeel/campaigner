<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\Segment;
use App\Models\Workspace;
use App\Support\SegmentRuleEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SegmentController extends Controller
{
    public function index(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.read');

        $segments = $workspace->segments()
            ->orderBy('name')
            ->get();

        return response()->json($segments);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.write');

        $validator = Validator::make($request->all(), [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('segments')->where('workspace_id', $workspace->id),
            ],
            'description' => 'nullable|string|max:500',
            'rules' => 'required|array',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        try {
            $rules = SegmentRuleEvaluator::validate($request->input('rules', []), $workspace->id);
        } catch (ValidationException $e) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $e->errors(),
            ], 422);
        }

        $segment = $workspace->segments()->create([
            'name' => $request->name,
            'description' => $request->description,
            'rules' => $rules,
        ]);

        return response()->json($segment, 201);
    }

    public function show(Workspace $workspace, Segment $segment): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.read');
        $this->authorizeSegment($workspace, $segment);

        return response()->json($segment);
    }

    public function update(Request $request, Workspace $workspace, Segment $segment): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.write');
        $this->authorizeSegment($workspace, $segment);

        $validator = Validator::make($request->all(), [
            'name' => [
                'sometimes',
                'string',
                'max:255',
                Rule::unique('segments')->where('workspace_id', $workspace->id)->ignore($segment->id),
            ],
            'description' => 'nullable|string|max:500',
            'rules' => 'sometimes|array',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $data = $request->only(['name', 'description']);

        if ($request->has('rules')) {
            try {
                $data['rules'] = SegmentRuleEvaluator::validate($request->input('rules', []), $workspace->id);
            } catch (ValidationException $e) {
                return response()->json([
                    'message' => 'Validation failed',
                    'errors' => $e->errors(),
                ], 422);
            }
        }

        $segment->update($data);

        return response()->json($segment->fresh());
    }

    public function destroy(Workspace $workspace, Segment $segment): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.delete');
        $this->authorizeSegment($workspace, $segment);

        $segment->delete();

        return response()->json(['message' => 'Segment deleted successfully']);
    }

    /**
     * Live contact count for a saved segment (active + subscribed + not suppressed).
     */
    public function previewCount(Workspace $workspace, Segment $segment): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.read');
        $this->authorizeSegment($workspace, $segment);

        return response()->json([
            'recipients' => $this->countMatching($workspace, $segment->rules ?? []),
        ]);
    }

    /**
     * Preview count from unsaved rules (before create/update).
     */
    public function previewCountDraft(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'segments.read');

        try {
            $rules = SegmentRuleEvaluator::validate($request->input('rules', []), $workspace->id);
        } catch (ValidationException $e) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $e->errors(),
            ], 422);
        }

        return response()->json([
            'recipients' => $this->countMatching($workspace, $rules),
        ]);
    }

    /**
     * @param  array{match?: string, conditions?: list<array<string, mixed>>}  $rules
     */
    private function countMatching(Workspace $workspace, array $rules): int
    {
        $query = Contact::query()
            ->where('workspace_id', $workspace->id)
            ->active()
            ->subscribed()
            ->whereNotExists(function ($sub) {
                $sub->selectRaw('1')
                    ->from('email_suppressions')
                    ->whereColumn('email_suppressions.email', 'contacts.email');
                \App\Models\EmailSuppression::constrainActive($sub);
            });

        SegmentRuleEvaluator::apply($query, $rules, $workspace->id);

        return (int) $query->count();
    }

    private function authorizeSegment(Workspace $workspace, Segment $segment): void
    {
        if ($segment->workspace_id !== $workspace->id) {
            abort(404, 'Segment not found');
        }
    }
}
