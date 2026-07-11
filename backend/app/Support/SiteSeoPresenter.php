<?php

namespace App\Support;

use App\Models\SiteSeoGlobal;
use App\Models\SiteSeoPage;

class SiteSeoPresenter
{
    public static function defaultOgImageUrl(): string
    {
        $siteUrl = rtrim((string) config('services.frontend.url', config('app.url')), '/');

        return $siteUrl . '/logo.png';
    }

    public static function ogImageUrl(?string $path): ?string
    {
        if (!$path) {
            return null;
        }

        return EmailHtml::publicAssetUrl($path);
    }

    public static function globalPayload(SiteSeoGlobal $global): array
    {
        return [
            'default_description' => $global->default_description,
            'default_keywords' => $global->default_keywords,
            'default_og_image_url' => self::ogImageUrl($global->default_og_image_path) ?? self::defaultOgImageUrl(),
            'default_robots' => $global->default_robots ?: 'index, follow',
        ];
    }

    public static function pagePayload(SiteSeoPage $page): array
    {
        return [
            'title' => $page->title,
            'description' => $page->description,
            'keywords' => $page->keywords,
            'og_image_url' => self::ogImageUrl($page->og_image_path),
            'noindex' => (bool) $page->noindex,
        ];
    }

    public static function publicResponse(): array
    {
        $global = SiteSeoGlobal::current();
        $pages = SiteSeoPage::query()->orderBy('path')->get();

        return [
            'global' => self::globalPayload($global),
            'pages' => $pages->mapWithKeys(
                fn (SiteSeoPage $page): array => [$page->path => self::pagePayload($page)]
            )->all(),
        ];
    }

    /**
     * Resolve SEO for a path using the same priority chain as frontend SeoContext.
     */
    public static function resolveForPath(string $path): array
    {
        $path = SiteSeoPage::normalizePath($path);
        $fallback = SiteSeoFallbacks::forPath($path);
        $global = SiteSeoGlobal::current();
        $page = SiteSeoPage::query()->where('path', $path)->first();

        $description = self::pickString(
            $page?->description,
            $global->default_description,
            $fallback['description'] ?? null,
            SiteSeoFallbacks::DEFAULT_SEO_DESCRIPTION
        );
        $keywords = self::pickString(
            $page?->keywords,
            $global->default_keywords,
            $fallback['keywords'] ?? null,
            SiteSeoFallbacks::DEFAULT_SEO_KEYWORDS
        );
        $image = self::pickString(
            self::ogImageUrl($page?->og_image_path),
            self::ogImageUrl($global->default_og_image_path),
            self::defaultOgImageUrl()
        );
        $title = self::pickString($page?->title, $fallback['title'] ?? null);
        $noindex = $page?->noindex ?? $fallback['noindex'] ?? false;
        $robots = $noindex ? 'noindex, nofollow' : ($global->default_robots ?: 'index, follow');

        $siteUrl = rtrim((string) config('services.frontend.url', config('app.url')), '/');
        $canonicalUrl = $path === '/' ? $siteUrl . '/' : $siteUrl . $path;
        $pageTitle = self::formatPageTitle($title);

        return [
            'path' => $path,
            'title' => $title,
            'page_title' => $pageTitle,
            'description' => $description,
            'keywords' => $keywords,
            'image' => $image,
            'robots' => $robots,
            'noindex' => $noindex,
            'canonical_url' => $canonicalUrl,
            'og_type' => 'website',
            'site_name' => SiteSeoFallbacks::SITE_NAME,
        ];
    }

    private static function pickString(?string ...$values): ?string
    {
        foreach ($values as $value) {
            if (is_string($value) && trim($value) !== '') {
                return $value;
            }
        }

        return null;
    }

    private static function formatPageTitle(?string $title): string
    {
        $siteName = SiteSeoFallbacks::SITE_NAME;

        if ($title) {
            return str_contains($title, $siteName) ? $title : "{$title} | {$siteName}";
        }

        return "{$siteName} — Email marketing platform for growing teams";
    }
}
