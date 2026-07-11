<?php

namespace App\Http\Controllers;

use App\Models\SiteSeoGlobal;
use App\Models\SiteSeoPage;
use App\Support\SiteSeoHtmlRenderer;
use App\Support\SiteSeoPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AdminSiteSeoController extends Controller
{
    private const OG_IMAGE_DIR = 'site-seo';

    public function index(): JsonResponse
    {
        $global = SiteSeoGlobal::current();
        $pages = SiteSeoPage::query()->orderBy('path')->get();

        return response()->json([
            'global' => [
                ...SiteSeoPresenter::globalPayload($global),
                'default_og_image_path' => $global->default_og_image_path,
            ],
            'pages' => $pages->map(fn (SiteSeoPage $page): array => [
                ...SiteSeoPresenter::pagePayload($page),
                'path' => $page->path,
                'og_image_path' => $page->og_image_path,
            ])->values(),
        ]);
    }

    public function updateGlobal(Request $request): JsonResponse
    {
        $data = $request->validate([
            'default_description' => 'nullable|string|max:5000',
            'default_keywords' => 'nullable|string|max:2000',
            'default_robots' => ['nullable', 'string', 'max:64', Rule::in(['index, follow', 'noindex, nofollow'])],
        ]);

        $global = SiteSeoGlobal::current();
        $global->update($data);
        SiteSeoHtmlRenderer::tryRenderAll();

        return response()->json([
            'global' => [
                ...SiteSeoPresenter::globalPayload($global->fresh()),
                'default_og_image_path' => $global->default_og_image_path,
            ],
        ]);
    }

    public function upsertPage(Request $request): JsonResponse
    {
        $data = $request->validate([
            'path' => 'required|string|max:255',
            'title' => 'nullable|string|max:255',
            'description' => 'nullable|string|max:5000',
            'keywords' => 'nullable|string|max:2000',
            'noindex' => 'sometimes|boolean',
        ]);

        $path = SiteSeoPage::normalizePath($data['path']);
        $page = SiteSeoPage::query()->firstOrNew(['path' => $path]);
        $page->fill([
            'title' => $data['title'] ?? null,
            'description' => $data['description'] ?? null,
            'keywords' => $data['keywords'] ?? null,
            'noindex' => $data['noindex'] ?? false,
        ]);
        $page->save();
        SiteSeoHtmlRenderer::tryRenderAll();

        return response()->json([
            'page' => [
                ...SiteSeoPresenter::pagePayload($page),
                'path' => $page->path,
                'og_image_path' => $page->og_image_path,
            ],
        ]);
    }

    public function uploadOgImage(Request $request): JsonResponse
    {
        $data = $request->validate([
            'scope' => ['required', Rule::in(['global', 'page'])],
            'path' => 'required_if:scope,page|nullable|string|max:255',
            'file' => 'required|file|image|mimes:jpeg,jpg,png,gif,webp|max:5120',
        ]);

        $storedPath = $this->storeUploadedImage($request->file('file'));

        if ($data['scope'] === 'global') {
            $global = SiteSeoGlobal::current();
            $this->deleteStoredImage($global->default_og_image_path);
            $global->update(['default_og_image_path' => $storedPath]);
            SiteSeoHtmlRenderer::tryRenderAll();

            return response()->json([
                'og_image_url' => SiteSeoPresenter::ogImageUrl($storedPath),
                'og_image_path' => $storedPath,
            ]);
        }

        $path = SiteSeoPage::normalizePath($data['path']);
        $page = SiteSeoPage::query()->firstOrCreate(['path' => $path]);
        $this->deleteStoredImage($page->og_image_path);
        $page->update(['og_image_path' => $storedPath]);
        SiteSeoHtmlRenderer::tryRenderAll();

        return response()->json([
            'path' => $page->path,
            'og_image_url' => SiteSeoPresenter::ogImageUrl($storedPath),
            'og_image_path' => $storedPath,
        ]);
    }

    public function deleteOgImage(Request $request): JsonResponse
    {
        $data = $request->validate([
            'scope' => ['required', Rule::in(['global', 'page'])],
            'path' => 'required_if:scope,page|nullable|string|max:255',
        ]);

        if ($data['scope'] === 'global') {
            $global = SiteSeoGlobal::current();
            $this->deleteStoredImage($global->default_og_image_path);
            $global->update(['default_og_image_path' => null]);
            SiteSeoHtmlRenderer::tryRenderAll();

            return response()->json(['success' => true]);
        }

        $path = SiteSeoPage::normalizePath($data['path']);
        $page = SiteSeoPage::query()->where('path', $path)->firstOrFail();
        $this->deleteStoredImage($page->og_image_path);
        $page->update(['og_image_path' => null]);
        SiteSeoHtmlRenderer::tryRenderAll();

        return response()->json(['success' => true]);
    }

    private function storeUploadedImage($file): string
    {
        $ext = strtolower($file->getClientOriginalExtension() ?: 'jpg');
        $name = Str::uuid() . '.' . $ext;

        return $file->storeAs(self::OG_IMAGE_DIR, $name, 'public');
    }

    private function deleteStoredImage(?string $path): void
    {
        if (!$path) {
            return;
        }

        Storage::disk('public')->delete($path);
    }
}
