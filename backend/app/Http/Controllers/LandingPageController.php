<?php

namespace App\Http\Controllers;

use App\Models\LandingPage;
use App\Models\Workspace;
use App\Support\LandingPageStarters;
use App\Support\PagesSubdomain;
use App\Services\PagesCustomDomainService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class LandingPageController extends Controller
{
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.read');
        PagesSubdomain::ensureForWorkspace($workspace);

        $pages = $workspace->landingPages()
            ->orderByDesc('updated_at')
            ->get()
            ->map(fn (LandingPage $page) => $page->setRelation('workspace', $workspace)->toEditorArray());

        return response()->json([
            'data' => $pages,
            'pages_subdomain' => $workspace->pages_subdomain,
            'pages_base_url' => app(PagesCustomDomainService::class)->publicBaseUrl($workspace)
                ?? PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
            'pages_scheme' => config('services.campaigner.pages_scheme', 'https'),
            'pages_host_suffix' => PagesSubdomain::hostSuffix(),
            'custom_domain' => $workspace->custom_domain,
            'custom_domain_status' => $workspace->custom_domain_status ?: 'none',
            'starters' => collect(LandingPageStarters::all())->map(fn ($s, $key) => [
                'key' => $key,
                'name' => $s['name'],
                'slug' => $s['slug'],
            ])->values(),
        ]);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');

        $data = $request->validate([
            'starter' => 'nullable|string|in:join,waitlist',
            'name' => 'nullable|string|max:255',
            'pages_subdomain' => 'nullable|string|max:63',
            'slug' => [
                'nullable',
                'string',
                'max:100',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('landing_pages', 'slug')->where('workspace_id', $workspace->id),
            ],
        ]);

        if (! empty($data['pages_subdomain'])) {
            $error = $this->applySubdomain($workspace, $data['pages_subdomain']);
            if ($error !== null) {
                return response()->json(['message' => $error], 422);
            }
        } else {
            PagesSubdomain::ensureForWorkspace($workspace);
        }

        $starterKey = $data['starter'] ?? 'join';
        $starter = LandingPageStarters::all()[$starterKey] ?? LandingPageStarters::join();

        $slug = $data['slug'] ?? $starter['slug'];
        $slug = $this->uniqueSlug($workspace, $slug);

        $page = LandingPage::create([
            'workspace_id' => $workspace->id,
            'name' => $data['name'] ?? $starter['name'],
            'slug' => $slug,
            'status' => 'draft',
            'blocks' => $starter['blocks'],
            'styles' => $starter['styles'],
            'thank_you' => $starter['thank_you'],
            'form_settings' => $starter['form_settings'],
            'seo' => $starter['seo'],
        ]);

        $workspace->refresh();

        return response()->json($page->setRelation('workspace', $workspace)->toEditorArray(), 201);
    }

    public function show(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.read');
        $this->assertPageBelongs($workspace, $landingPage);
        PagesSubdomain::ensureForWorkspace($workspace);

        return response()->json(array_merge(
            $landingPage->setRelation('workspace', $workspace)->toEditorArray(),
            [
                'pages_base_url' => PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
                'pages_subdomain' => $workspace->pages_subdomain,
                'pages_scheme' => config('services.campaigner.pages_scheme', 'https'),
            ],
        ));
    }

    public function update(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');
        $this->assertPageBelongs($workspace, $landingPage);

        $data = $request->validate([
            'name' => 'sometimes|string|max:255',
            'slug' => [
                'sometimes',
                'string',
                'max:100',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('landing_pages', 'slug')
                    ->where('workspace_id', $workspace->id)
                    ->ignore($landingPage->id),
            ],
            'blocks' => 'sometimes|array',
            'blocks.*.id' => 'required|string|max:64',
            'blocks.*.type' => 'required|string|in:hero,text,image,form,button',
            'blocks.*.headline' => 'nullable|string|max:500',
            'blocks.*.subheadline' => 'nullable|string|max:2000',
            'blocks.*.background_image' => 'nullable|string|max:2000',
            'blocks.*.align' => 'nullable|string|in:center,left',
            'blocks.*.body' => 'nullable|string|max:20000',
            'blocks.*.url' => 'nullable|string|max:2000',
            'blocks.*.alt' => 'nullable|string|max:500',
            'blocks.*.width' => 'nullable|integer|min:1|max:4000',
            'blocks.*.label' => 'nullable|string|max:200',
            'blocks.*.style' => 'nullable|string|in:primary,secondary',
            'styles' => 'sometimes|array',
            'styles.background' => 'nullable|string|max:64',
            'styles.text_color' => 'nullable|string|max:64',
            'styles.accent' => 'nullable|string|max:64',
            'styles.font' => 'nullable|string|max:255',
            'styles.max_width' => 'nullable|integer|min:320|max:1200',
            'thank_you' => 'sometimes|array',
            'thank_you.mode' => 'sometimes|string|in:message,redirect',
            'thank_you.message' => 'nullable|string|max:2000',
            'thank_you.redirect_url' => 'nullable|string|max:2000',
            'form_settings' => 'sometimes|array',
            'form_settings.button_label' => 'nullable|string|max:100',
            'form_settings.button_color' => 'nullable|string|max:64',
            'form_settings.collect_first_name' => 'nullable|boolean',
            'form_settings.collect_last_name' => 'nullable|boolean',
            'form_settings.collect_phone' => 'nullable|boolean',
            'form_settings.collect_company' => 'nullable|boolean',
            'form_settings.collect_business_type' => 'nullable|boolean',
            'form_settings.collect_notes' => 'nullable|boolean',
            'form_settings.tag_ids' => 'nullable|array',
            'form_settings.tag_ids.*' => 'integer',
            'form_settings.gdpr_consent_text' => 'nullable|string|max:2000',
            'form_settings.privacy_policy_url' => 'nullable|string|max:2000',
            'seo' => 'sometimes|array',
            'seo.title' => 'nullable|string|max:255',
            'seo.description' => 'nullable|string|max:500',
        ]);

        if (isset($data['blocks'])) {
            $formCount = collect($data['blocks'])->where('type', 'form')->count();
            if ($formCount > 1) {
                return response()->json(['message' => 'Only one form block is allowed per page.'], 422);
            }
        }

        $landingPage->fill($data);
        $landingPage->save();

        return response()->json(array_merge(
            $landingPage->fresh()->setRelation('workspace', $workspace)->toEditorArray(),
            [
                'pages_base_url' => PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
                'pages_subdomain' => $workspace->pages_subdomain,
            ],
        ));
    }

    public function destroy(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.delete');
        $this->assertPageBelongs($workspace, $landingPage);
        $landingPage->delete();

        return response()->json(['ok' => true]);
    }

    public function publish(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');
        $this->assertPageBelongs($workspace, $landingPage);
        PagesSubdomain::ensureForWorkspace($workspace);

        $landingPage->status = 'published';
        $landingPage->published_at = now();
        $landingPage->save();

        return response()->json(array_merge(
            $landingPage->setRelation('workspace', $workspace)->toEditorArray(),
            [
                'pages_base_url' => PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
                'pages_subdomain' => $workspace->pages_subdomain,
            ],
        ));
    }

    public function unpublish(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');
        $this->assertPageBelongs($workspace, $landingPage);

        $landingPage->status = 'draft';
        $landingPage->save();

        return response()->json(array_merge(
            $landingPage->setRelation('workspace', $workspace)->toEditorArray(),
            [
                'pages_base_url' => PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
                'pages_subdomain' => $workspace->pages_subdomain,
            ],
        ));
    }

    public function updateSubdomain(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');

        $data = $request->validate([
            'pages_subdomain' => 'required|string|max:63',
        ]);

        $error = $this->applySubdomain($workspace, $data['pages_subdomain']);
        if ($error !== null) {
            return response()->json(['message' => $error], 422);
        }

        return response()->json([
            'pages_subdomain' => $workspace->pages_subdomain,
            'pages_base_url' => PagesSubdomain::publicBaseUrl($workspace->pages_subdomain),
            'pages_scheme' => config('services.campaigner.pages_scheme', 'https'),
        ]);
    }

    /**
     * @return string|null Error message, or null on success
     */
    private function applySubdomain(Workspace $workspace, string $raw): ?string
    {
        $subdomain = PagesSubdomain::normalize($raw);

        if (PagesSubdomain::isReserved($subdomain)) {
            return 'That subdomain is reserved.';
        }

        if (! PagesSubdomain::isAvailable($subdomain, $workspace->id)) {
            return 'That subdomain is already taken.';
        }

        $workspace->pages_subdomain = $subdomain;
        $workspace->save();

        return null;
    }

    private function assertPageBelongs(Workspace $workspace, LandingPage $landingPage): void
    {
        if ((int) $landingPage->workspace_id !== (int) $workspace->id) {
            abort(404);
        }
    }

    private function uniqueSlug(Workspace $workspace, string $preferred): string
    {
        $base = Str::slug($preferred) ?: 'page';
        $slug = $base;
        $n = 1;
        while (LandingPage::where('workspace_id', $workspace->id)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.(++$n);
        }

        return $slug;
    }
}
