<?php

namespace App\Http\Controllers;

use App\Models\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class EmailAssetController extends Controller
{
    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $validator = Validator::make($request->all(), [
            'file' => 'required|file|image|mimes:jpeg,jpg,png,gif,webp|max:5120',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors'  => $validator->errors(),
            ], 422);
        }

        $file = $request->file('file');
        $ext  = strtolower($file->getClientOriginalExtension() ?: 'jpg');
        $name = Str::uuid() . '.' . $ext;
        $path = $file->storeAs("email-assets/{$workspace->id}", $name, 'public');
        $url  = \App\Support\EmailHtml::publicAssetUrl($path);

        return response()->json([
            'data' => [
                ['type' => 'image', 'src' => $url],
            ],
        ], 201);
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
