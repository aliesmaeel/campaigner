<?php

namespace App\Http\Controllers;

use App\Models\EmailTemplate;
use App\Models\Workspace;
use App\Support\EmailHtml;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;

class EmailTemplateController extends Controller
{
    public function index(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $templates = $workspace->emailTemplates()
            ->orderBy('created_at', 'desc')
            ->get(['id', 'name', 'description', 'category', 'content_html', 'created_at']);

        return response()->json($templates);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $validator = Validator::make($request->all(), [
            'name'         => 'required|string|max:255',
            'description'  => 'nullable|string|max:500',
            'category'     => 'nullable|string|max:100',
            'content_html' => 'required|string',
            'content_json' => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $contentHtml = EmailHtml::hostImagesInHtml($request->content_html, $workspace->id);

        $template = $workspace->emailTemplates()->create([
            'name'         => $request->name,
            'description'  => $request->description,
            'category'     => $request->category ?? 'custom',
            'content_html' => $contentHtml,
            'content_json' => $request->content_json,
            'is_system'    => false,
        ]);

        return response()->json($template, 201);
    }

    public function show(Workspace $workspace, EmailTemplate $emailTemplate): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeTemplate($workspace, $emailTemplate);

        return response()->json($emailTemplate);
    }

    public function update(Request $request, Workspace $workspace, EmailTemplate $emailTemplate): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeTemplate($workspace, $emailTemplate);

        $validator = Validator::make($request->all(), [
            'name'         => 'sometimes|string|max:255',
            'description'  => 'nullable|string|max:500',
            'category'     => 'nullable|string|max:100',
            'content_html' => 'sometimes|string',
            'content_json' => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $data = $request->only([
            'name',
            'description',
            'category',
            'content_html',
            'content_json',
        ]);

        if (!empty($data['content_html'])) {
            $data['content_html'] = EmailHtml::hostImagesInHtml($data['content_html'], $workspace->id);
        }

        $emailTemplate->update($data);

        return response()->json($emailTemplate);
    }

    public function destroy(Workspace $workspace, EmailTemplate $emailTemplate): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);
        $this->authorizeTemplate($workspace, $emailTemplate);

        $emailTemplate->delete();

        return response()->json(['message' => 'Template deleted successfully']);
    }

    private function authorizeTemplate(Workspace $workspace, EmailTemplate $emailTemplate): void
    {
        if ($emailTemplate->workspace_id !== $workspace->id) {
            abort(404, 'Template not found');
        }
    }

    private function authorizeWorkspaceAccess(Workspace $workspace): void
    {
        $user = auth()->user();
        if (
            $workspace->owner_id !== $user->id &&
            !$workspace->users()->where('user_id', $user->id)->exists()
        ) {
            abort(403, 'Unauthorized');
        }
    }
}
