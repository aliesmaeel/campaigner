<?php

namespace App\Http\Controllers;

use App\Models\Workspace;
use App\Support\EmailHtml;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class EmailAssetController extends Controller
{
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $dir  = "email-assets/{$workspace->id}";
        $disk = Storage::disk('public');

        if (!$disk->exists($dir)) {
            return response()->json(['data' => []]);
        }

        $assets = collect($disk->files($dir))
            ->filter(static fn (string $path): bool => (bool) preg_match('/\.(jpe?g|png|gif|webp)$/i', $path))
            ->map(function (string $path) use ($disk): array {
                $filename = basename($path);

                return [
                    'id'         => $filename,
                    'type'       => 'image',
                    'src'        => EmailHtml::publicAssetUrl($path),
                    'name'       => $filename,
                    'updated_at' => date('c', $disk->lastModified($path)),
                ];
            })
            ->sortByDesc('updated_at')
            ->values();

        return response()->json(['data' => $assets]);
    }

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
        $url  = EmailHtml::publicAssetUrl($path);

        return response()->json([
            'data' => [
                [
                    'id'   => $name,
                    'type' => 'image',
                    'src'  => $url,
                    'name' => $file->getClientOriginalName(),
                ],
            ],
        ], 201);
    }

    public function destroy(Request $request, Workspace $workspace, string $assetId): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $assetId = basename($assetId);
        if (!preg_match('/^[a-f0-9\-]+\.(jpe?g|png|gif|webp)$/i', $assetId)) {
            return response()->json(['message' => 'Invalid asset'], 422);
        }

        $path = "email-assets/{$workspace->id}/{$assetId}";
        $disk = Storage::disk('public');

        if (!$disk->exists($path)) {
            return response()->json(['message' => 'Asset not found'], 404);
        }

        $disk->delete($path);

        return response()->json(['message' => 'Asset deleted']);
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
