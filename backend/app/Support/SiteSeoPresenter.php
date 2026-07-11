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
}
