<?php

namespace App\Support;

use App\Models\Workspace;
use Illuminate\Support\Str;

class PagesSubdomain
{
    /** @var list<string> */
    public const RESERVED = [
        'www', 'app', 'api', 'pages', 'mail', 'demo', 'admin', 'static',
        'assets', 'cdn', 'status', 'help', 'support', 'billing', 'docs',
        'blog', 'email', 'smtp', 'ns1', 'ns2', 'ftp', 'ssh', 'root',
    ];

    public static function normalize(string $value): string
    {
        $slug = Str::slug(strtolower(trim($value)));
        $slug = preg_replace('/[^a-z0-9-]/', '', $slug) ?? '';
        $slug = trim($slug, '-');

        if ($slug === '') {
            $slug = 'site';
        }

        if (strlen($slug) > 63) {
            $slug = rtrim(substr($slug, 0, 63), '-');
        }

        return $slug;
    }

    public static function isReserved(string $subdomain): bool
    {
        return in_array(strtolower($subdomain), self::RESERVED, true);
    }

    public static function isAvailable(string $subdomain, ?int $exceptWorkspaceId = null): bool
    {
        $subdomain = self::normalize($subdomain);

        if ($subdomain === '' || self::isReserved($subdomain)) {
            return false;
        }

        $query = Workspace::where('pages_subdomain', $subdomain);
        if ($exceptWorkspaceId !== null) {
            $query->where('id', '!=', $exceptWorkspaceId);
        }

        return ! $query->exists();
    }

    /**
     * Allocate a globally unique pages_subdomain from a preferred base.
     */
    public static function allocate(string $preferred, ?int $exceptWorkspaceId = null): string
    {
        $base = self::normalize($preferred);
        if (self::isReserved($base)) {
            $base = 'site-'.$base;
            $base = self::normalize($base);
        }

        $candidate = $base;
        $n = 1;
        while (! self::isAvailable($candidate, $exceptWorkspaceId)) {
            $suffix = '-'.(++$n);
            $trimmed = substr($base, 0, max(1, 63 - strlen($suffix)));
            $candidate = rtrim($trimmed, '-').$suffix;
        }

        return $candidate;
    }

    public static function ensureForWorkspace(Workspace $workspace): string
    {
        if ($workspace->pages_subdomain) {
            return $workspace->pages_subdomain;
        }

        $subdomain = self::allocate($workspace->slug ?: $workspace->name ?: 'site');
        $workspace->pages_subdomain = $subdomain;
        $workspace->save();

        return $subdomain;
    }

    public static function publicBaseUrl(string $subdomain): string
    {
        $domain = config('services.campaigner.pages_domain', 'pages.swiftcampaign.net');
        $scheme = config('services.campaigner.pages_scheme', 'https');
        $port = self::resolvedPort();

        $host = "{$subdomain}.{$domain}";
        if ($port !== null) {
            $host .= ':'.$port;
        }

        return rtrim("{$scheme}://{$host}", '/');
    }

    /**
     * Host suffix after the subdomain, e.g. "pages.localhost:8000".
     */
    public static function hostSuffix(): string
    {
        $domain = (string) config('services.campaigner.pages_domain', 'pages.swiftcampaign.net');
        $port = self::resolvedPort();

        return $port !== null ? "{$domain}:{$port}" : $domain;
    }

    public static function pageUrl(string $subdomain, string $slug): string
    {
        return self::publicBaseUrl($subdomain).'/'.ltrim($slug, '/');
    }

    /**
     * Non-default port for public page URLs (local artisan serve), or null for 80/443.
     */
    public static function resolvedPort(): ?int
    {
        $explicit = config('services.campaigner.pages_port');
        if ($explicit !== null && $explicit !== '') {
            $port = (int) $explicit;

            return self::isDefaultPort($port) ? null : $port;
        }

        $scheme = (string) config('services.campaigner.pages_scheme', 'https');
        if ($scheme !== 'http') {
            return null;
        }

        $appUrl = (string) config('app.url', '');
        $port = parse_url($appUrl, PHP_URL_PORT);
        if ($port === null || $port === false) {
            return null;
        }

        $port = (int) $port;

        return self::isDefaultPort($port) ? null : $port;
    }

    private static function isDefaultPort(int $port): bool
    {
        $scheme = (string) config('services.campaigner.pages_scheme', 'https');

        return ($scheme === 'https' && $port === 443)
            || ($scheme === 'http' && $port === 80);
    }
}
