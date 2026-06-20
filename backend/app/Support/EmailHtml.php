<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class EmailHtml
{
    /**
     * Fix GrapesJS output and legacy campaigns so clients render one valid document.
     */
    public static function normalize(string $html): string
    {
        $html = trim($html);

        if ($html !== '' && str_contains($html, '&lt;') && !preg_match('/<[a-z][\s>]/i', $html)) {
            $html = html_entity_decode($html, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }

        // Drop anything after the document (orphaned footers show as plain text in Gmail).
        if (preg_match('/<\/html>\s*/is', $html, $m, PREG_OFFSET_CAPTURE)) {
            $end  = $m[0][1] + strlen($m[0][0]);
            $html = substr($html, 0, $end);
        }

        // Double <body> from wrapping getHtml() output that already includes <body>.
        $html = preg_replace('/<body[^>]*>\s*<body[^>]*>/i', '<body>', $html, 1) ?? $html;
        $html = preg_replace('/<\/body>\s*<\/body>/i', '</body>', $html, 1) ?? $html;

        $html = self::normalizeImages($html);

        return trim($html);
    }

    /**
     * Make images fluid so they fill the email container on desktop and mobile clients.
     */
    public static function normalizeImages(string $html): string
    {
        $fluidStyle = 'display:block;width:100%;max-width:100%;height:auto;border:0;';

        $result = preg_replace_callback('/<img\b([^>]*)>/i', function (array $m) use ($fluidStyle): string {
            $attrs = $m[1];

            if (!preg_match('/\bclass\s*=/i', $attrs)) {
                $attrs .= ' class="em-img"';
            } elseif (!preg_match('/\bem-img\b/', $attrs)) {
                $attrs = preg_replace(
                    '/\bclass\s*=\s*["\']([^"\']*)["\']/i',
                    'class="$1 em-img"',
                    $attrs,
                    1
                ) ?? $attrs;
            }

            if (preg_match('/\bstyle\s*=\s*["\']([^"\']*)["\']/i', $attrs, $styleMatch)) {
                $style = rtrim($styleMatch[1], '; ');
                if (!preg_match('/display\s*:/i', $style)) {
                    $style .= ';display:block';
                }
                if (!preg_match('/\bwidth\s*:/i', $style)) {
                    $style .= ';width:100%';
                }
                if (!preg_match('/max-width\s*:/i', $style)) {
                    $style .= ';max-width:100%';
                }
                if (!preg_match('/height\s*:/i', $style)) {
                    $style .= ';height:auto';
                }
                $attrs = preg_replace(
                    '/\bstyle\s*=\s*["\'][^"\']*["\']/i',
                    'style="' . $style . '"',
                    $attrs,
                    1
                ) ?? $attrs;
            } else {
                $attrs .= ' style="' . $fluidStyle . '"';
            }

            $attrs = preg_replace_callback(
                '/\bwidth\s*=\s*["\']?(\d+)["\']?/i',
                static fn (array $w): string => ((int) $w[1] < 600) ? '' : $w[0],
                $attrs
            ) ?? $attrs;

            return '<img' . $attrs . '>';
        }, $html);

        return $result ?? $html;
    }

    public static function publicAssetUrl(string $path): string
    {
        $relative = Storage::disk('public')->url($path);

        if (str_starts_with($relative, 'http://') || str_starts_with($relative, 'https://')) {
            return $relative;
        }

        return self::assetBaseUrl() . '/' . ltrim($relative, '/');
    }

    /** Convert embedded/relative image URLs to publicly hosted paths (for save + send). */
    public static function hostImagesInHtml(string $html, int $workspaceId): string
    {
        $html = self::resolveEmbeddedImages($html, $workspaceId);

        return self::absolutizeAssetUrls($html);
    }

    private static function assetBaseUrl(): string
    {
        return rtrim((string) config('services.campaigner.asset_url', config('app.url')), '/');
    }

    /**
     * Persist inline base64 images and replace with public URLs email clients can load.
     */
    public static function resolveEmbeddedImages(string $html, int $workspaceId): string
    {
        static $uploaded = [];

        $result = preg_replace_callback(
            '/\bsrc=(["\'])data:image\/([\w+]+);base64,([^"\']+)\1/i',
            function (array $m) use ($workspaceId, &$uploaded) {
                $hash = md5($m[3]);
                if (!isset($uploaded[$hash])) {
                    $binary = base64_decode($m[3], true);
                    if ($binary === false) {
                        return $m[0];
                    }
                    $ext = match (strtolower($m[2])) {
                        'jpeg', 'jpg' => 'jpg',
                        'png' => 'png',
                        'gif' => 'gif',
                        'webp' => 'webp',
                        default => 'png',
                    };
                    $path = "email-assets/{$workspaceId}/" . Str::uuid() . '.' . $ext;
                    Storage::disk('public')->put($path, $binary);
                    $uploaded[$hash] = self::publicAssetUrl($path);
                }

                return 'src=' . $m[1] . $uploaded[$hash] . $m[1];
            },
            $html
        );

        return $result ?? $html;
    }

    /** Turn relative /storage paths into absolute URLs for inbox clients. */
    public static function absolutizeAssetUrls(string $html): string
    {
        $base = self::assetBaseUrl();

        $html = preg_replace_callback(
            '/\bsrc=(["\'])(\/storage\/[^"\']+)\1/i',
            static fn (array $m): string => 'src=' . $m[1] . $base . $m[2] . $m[1],
            $html
        ) ?? $html;

        return preg_replace_callback(
            '/\bsrc=(["\'])storage\/([^"\']+)\1/i',
            static fn (array $m): string => 'src=' . $m[1] . $base . '/storage/' . $m[2] . $m[1],
            $html
        ) ?? $html;
    }

    public static function hasUnsubscribeLink(string $html): bool
    {
        return str_contains($html, '{{unsubscribe_url}}')
            || (bool) preg_match('#/unsubscribe/\d+/\d+#', $html)
            || (bool) preg_match('/>\s*Unsubscribe\s*<\/a>/iu', $html)
            || str_contains($html, 'em-foot');
    }

    /** Append mobile layout rules when older saved templates omitted them. */
    public static function appendResponsiveStylesToHead(string $head): string
    {
        if (preg_match('/@media\s+only\s+screen\s+and\s+\(\s*max-width\s*:\s*600px\s*\)/i', $head)) {
            return $head;
        }

        return $head . '<style type="text/css">' . self::responsiveMediaCss() . '</style>';
    }

    private static function responsiveMediaCss(): string
    {
        return '@media only screen and (max-width:600px){'
            . '.em-wrap{padding:16px 8px!important}'
            . '.em-head{padding:20px!important}'
            . '.em-body{padding:24px 20px!important}'
            . '.em-foot{padding:16px 20px!important}'
            . '.em-title{font-size:20px!important;line-height:1.3!important}'
            . '.em-btn{display:block!important;width:100%!important;box-sizing:border-box!important;text-align:center!important}'
            . '.em-code{padding:12px 20px!important}'
            . '.em-step-num{width:28px!important;height:28px!important;font-size:12px!important}'
            . '.em-badge{padding:16px 20px!important}'
            . '.em-text-row__col{display:block!important;width:100%!important;}'
            . '.em-text-body.em-text-half{display:block!important;width:100%!important;}'
            . '.em-text-body{display:block!important;width:100%!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;}'
            . '.em-text-slot{width:100%!important;}'
            . 'table{max-width:100%!important;}'
            . 'table[width]{width:100%!important;max-width:100%!important;}'
            . '.em-wrap table{width:100%!important;max-width:100%!important;}'
            . 'img,.em-img{max-width:100%!important;height:auto!important;}'
            . '}';
    }

    /**
     * Rebuild a single valid HTML document; optionally append footer inside <body>.
     */
    public static function prepareForSend(string $html, ?string $footerFragment = null, ?int $workspaceId = null): string
    {
        if ($workspaceId !== null) {
            $html = self::resolveEmbeddedImages($html, $workspaceId);
        }
        $html = self::absolutizeAssetUrls($html);
        $html = self::normalize($html);

        $head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
        if (preg_match('/<head[^>]*>(.*?)<\/head>/is', $html, $m)) {
            $extracted = trim($m[1]);
            if ($extracted !== '') {
                $head = $extracted;
            }
        }
        $head = self::appendResponsiveStylesToHead($head);

        if (preg_match('/<body[^>]*>(.*)<\/body>/is', $html, $m)) {
            $body = $m[1];
        } elseif (preg_match('/<!DOCTYPE|<html\b/i', $html)) {
            $body = preg_replace('/<\/?html[^>]*>/i', '', $html) ?? $html;
            $body = preg_replace('/<head[^>]*>.*?<\/head>/is', '', $body) ?? $body;
            $body = preg_replace('/<!DOCTYPE[^>]*>/i', '', $body) ?? $body;
            $body = preg_replace('/<\/?body[^>]*>/i', '', $body) ?? $body;
        } else {
            $body = $html;
        }

        $body = trim($body);

        if ($footerFragment !== null && !self::hasUnsubscribeLink($body) && !self::hasUnsubscribeLink($html)) {
            $body .= $footerFragment;
        }

        return '<!DOCTYPE html><html><head>' . $head . '</head><body>' . $body . '</body></html>';
    }

    public static function injectBeforeBodyClose(string $html, string $fragment): string
    {
        return self::prepareForSend($html, self::hasUnsubscribeLink($html) ? null : $fragment);
    }

    /**
     * Human-readable plain text for inbox preview (never raw HTML/CSS).
     */
    public static function plainTextSnippet(string $html): string
    {
        if (preg_match('/<body[^>]*>(.*)<\/body>/is', $html, $m)) {
            $html = $m[1];
        }

        $html = preg_replace('/<style[^>]*>.*?<\/style>/is', '', $html) ?? $html;
        $html = preg_replace('/<br\s*\/?>/i', "\n", $html) ?? $html;
        $text = html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = preg_replace("/[ \t]+\n/", "\n", $text) ?? $text;
        $text = preg_replace("/\n{3,}/", "\n\n", trim($text)) ?? trim($text);

        if ($text === '' || str_contains($text, '<')) {
            return '';
        }

        return $text;
    }
}
