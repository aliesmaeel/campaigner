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
        $this->authorizeWorkspace($workspace, 'templates.read');

        $templates = $workspace->emailTemplates()
            ->orderBy('created_at', 'desc')
            ->get(['id', 'name', 'description', 'category', 'content_html', 'created_at']);

        return response()->json($templates);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'templates.write');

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
        $this->authorizeWorkspace($workspace, 'templates.read');
        $this->authorizeTemplate($workspace, $emailTemplate);

        return response()->json($emailTemplate);
    }

    public function update(Request $request, Workspace $workspace, EmailTemplate $emailTemplate): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'templates.write');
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
        $this->authorizeWorkspace($workspace, 'templates.delete');
        $this->authorizeTemplate($workspace, $emailTemplate);

        $emailTemplate->delete();

        return response()->json(['message' => 'Template deleted successfully']);
    }

    public function move(Request $request, Workspace $workspace, EmailTemplate $emailTemplate): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'templates.write');
        $this->authorizeTemplate($workspace, $emailTemplate);

        if (!$request->user()?->isSuperAdmin()) {
            abort(403, 'Super admin access required');
        }

        $validator = Validator::make($request->all(), [
            'target_workspace_id' => 'required|integer|exists:workspaces,id',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $target = Workspace::findOrFail($request->target_workspace_id);

        if ($target->id === $workspace->id) {
            return response()->json(['message' => 'Target workspace must be different from the current workspace'], 422);
        }

        $this->authorizeWorkspace($target, 'templates.write');

        $contentHtml = EmailHtml::hostImagesInHtml($emailTemplate->content_html ?? '', $target->id);

        $emailTemplate->update([
            'workspace_id' => $target->id,
            'content_html' => $contentHtml,
        ]);

        return response()->json($emailTemplate->fresh());
    }

    private function authorizeTemplate(Workspace $workspace, EmailTemplate $emailTemplate): void
    {
        if ($emailTemplate->workspace_id !== $workspace->id) {
            abort(404, 'Template not found');
        }
    }
}
