<?php

namespace App\Http\Controllers;

use App\Models\RetiredProTemplate;
use App\Models\Workspace;
use App\Support\EmailHtml;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class AdminProTemplateController extends Controller
{
    /** IDs of professional templates removed from the shared catalog. */
    public function retired(): JsonResponse
    {
        $ids = RetiredProTemplate::query()
            ->orderBy('pro_template_id')
            ->pluck('pro_template_id');

        return response()->json($ids);
    }

    /**
     * Create a saved template on a tenant workspace and retire the professional catalog entry.
     */
    public function move(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'pro_template_id'     => 'required|string|max:100',
            'target_workspace_id' => 'required|integer|exists:workspaces,id',
            'name'                => 'required|string|max:255',
            'description'         => 'nullable|string|max:500',
            'content_html'        => 'required|string',
            'content_json'        => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $proId = $request->pro_template_id;

        if (RetiredProTemplate::where('pro_template_id', $proId)->exists()) {
            return response()->json(['message' => 'This professional template was already moved'], 422);
        }

        $target = Workspace::findOrFail($request->target_workspace_id);
        $this->authorizeWorkspace($target, 'templates.write');

        $contentHtml = EmailHtml::hostImagesInHtml($request->content_html, $target->id);

        $template = $target->emailTemplates()->create([
            'name'         => $request->name,
            'description'  => $request->description,
            'category'     => 'custom',
            'content_html' => $contentHtml,
            'content_json' => $request->content_json,
            'is_system'    => false,
        ]);

        RetiredProTemplate::create([
            'pro_template_id'       => $proId,
            'name'                  => $request->name,
            'moved_to_workspace_id' => $target->id,
            'moved_by_user_id'      => $request->user()->id,
        ]);

        return response()->json([
            'template' => $template,
            'retired_pro_template_id' => $proId,
        ], 201);
    }
}
