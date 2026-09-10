<?php

namespace App\Http\Controllers;

use App\Models\LandingPage;
use App\Models\Workspace;
use App\Support\LandingPageBlocks;
use App\Support\LandingPageRenderer;
use App\Support\LandingPageStarters;
use App\Support\PagesSubdomain;
use App\Services\PagesCustomDomainService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class LandingPageController extends Controller
{
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.read');
        PagesSubdomain::ensureForWorkspace($workspace);

        $query = $workspace->landingPages()->orderByDesc('updated_at');

        // The builder's page switcher only needs identity, not every block.
        if ($request->boolean('summary')) {
            $pages = $query->get(['id', 'name', 'slug', 'status', 'updated_at'])
                ->map(fn (LandingPage $page) => [
                    'id' => $page->id,
                    'name' => $page->name,
                    'slug' => $page->slug,
                    'status' => $page->status,
                    'updated_at' => $page->updated_at?->toIso8601String(),
                ]);
        } else {
            $pages = $query->get()
                ->map(fn (LandingPage $page) => $page->setRelation('workspace', $workspace)->toEditorArray());
        }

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
            ...LandingPageBlocks::rules(),
            'styles' => 'sometimes|array',
            'styles.background' => 'nullable|string|max:64',
            'styles.text_color' => 'nullable|string|max:64',
            'styles.accent' => 'nullable|string|max:64',
            'styles.font' => 'nullable|string|max:255',
            'styles.max_width' => 'nullable|integer|min:320|max:1440',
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

    /**
     * A short-lived signed URL that renders the draft in a real tab. The editor
     * opens this instead of a blob: URL, which browsers treat as a non-secure
     * origin and block from loading images off localhost / private networks.
     */
    public function previewLink(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.read');
        $this->assertPageBelongs($workspace, $landingPage);

        return response()->json([
            'url' => URL::temporarySignedRoute('landing-pages.preview', now()->addMinutes(30), ['landingPage' => $landingPage->id]),
        ]);
    }

    /** Renders a draft for a signed preview link (no session; the signature is the authorisation). */
    public function previewPage(Request $request, LandingPage $landingPage): Response
    {
        $workspace = $landingPage->workspace;
        abort_unless($workspace, 404);

        return response(LandingPageRenderer::view($landingPage, $workspace)->render(), 200, [
            'Content-Type' => 'text/html; charset=utf-8',
            'X-Robots-Tag' => 'noindex',
        ]);
    }

    /** The page rendered exactly as the public route would, for download from the editor. */
    public function previewHtml(Request $request, Workspace $workspace, LandingPage $landingPage): Response
    {
        $this->authorizeWorkspace($workspace, 'pages.read');
        $this->assertPageBelongs($workspace, $landingPage);

        $html = LandingPageRenderer::view($landingPage, $workspace)->render();

        return response($html, 200, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    /** Copy a page, including its blocks and design, as a new draft. */
    public function duplicate(Request $request, Workspace $workspace, LandingPage $landingPage): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');
        $this->assertPageBelongs($workspace, $landingPage);

        $data = $request->validate([
            'name' => 'nullable|string|max:255',
            'slug' => ['nullable', 'string', 'max:100', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
        ]);

        $name = $data['name'] ?? $landingPage->name.' (copy)';

        $copy = LandingPage::create([
            'workspace_id' => $workspace->id,
            'name' => $name,
            'slug' => $this->uniqueSlug($workspace, $data['slug'] ?? $landingPage->slug),
            'status' => 'draft',
            'blocks' => $landingPage->blocks ?? [],
            'styles' => $landingPage->styles,
            'thank_you' => $landingPage->thank_you,
            'form_settings' => $landingPage->form_settings,
            'seo' => $landingPage->seo,
        ]);

        return response()->json($copy->setRelation('workspace', $workspace)->toEditorArray(), 201);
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
