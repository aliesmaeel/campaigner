<?php

namespace App\Support;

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

        return trim($html);
    }

    public static function hasUnsubscribeLink(string $html): bool
    {
        return str_contains($html, '{{unsubscribe_url}}')
            || (bool) preg_match('#/unsubscribe/\d+/\d+#', $html)
            || (bool) preg_match('/>\s*Unsubscribe\s*<\/a>/iu', $html)
            || str_contains($html, 'em-foot');
    }

    /**
     * Rebuild a single valid HTML document; optionally append footer inside <body>.
     */
    public static function prepareForSend(string $html, ?string $footerFragment = null): string
    {
        $html = self::normalize($html);

        $head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
        if (preg_match('/<head[^>]*>(.*?)<\/head>/is', $html, $m)) {
            $extracted = trim($m[1]);
            if ($extracted !== '') {
                $head = $extracted;
            }
        }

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
