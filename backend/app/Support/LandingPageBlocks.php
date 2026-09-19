<?php

namespace App\Support;

/**
 * Block vocabulary shared by the landing page editor, validation and the
 * public renderer.
 */
class LandingPageBlocks
{
    public const TYPES = [
        'header', 'hero', 'text', 'image', 'button', 'form', 'video', 'features',
        'testimonial', 'swiper', 'list', 'divider', 'spacer', 'footer', 'copyright', 'container',
        'accordion', 'stats', 'logos', 'pricing', 'cta', 'gallery', 'popup', 'html',
    ];

    /** Types that may be nested inside a container (one level deep, no full-bleed blocks). */
    public const CHILD_TYPES = [
        'hero', 'text', 'image', 'button', 'form', 'video', 'features',
        'testimonial', 'swiper', 'list', 'divider', 'spacer',
        'accordion', 'stats', 'logos', 'pricing', 'cta', 'gallery', 'html',
    ];

    /**
     * Validation rules for a `blocks` array (keys are relative to the request root).
     *
     * @return array<string, string>
     */
    public static function rules(): array
    {
        return [
            'blocks' => 'sometimes|array|max:100',
            ...self::blockRules('blocks.*', self::TYPES),
            'blocks.*.children' => 'nullable|array|max:50',
            ...self::blockRules('blocks.*.children.*', self::CHILD_TYPES),
        ];
    }

    /**
     * Rules for one block level. `$prefix` is e.g. "blocks.*".
     *
     * @param  list<string>  $types
     * @return array<string, string>
     */
    private static function blockRules(string $prefix, array $types): array
    {
        $rules = [
            'blocks.*.id' => 'required|string|max:64',
            'blocks.*.type' => 'required|string|in:'.implode(',', $types),
            // container / popup
            'blocks.*.container_width' => 'nullable|integer|min:320|max:1400',
            'blocks.*.trigger' => 'nullable|string|in:button,load,exit,scroll',
            'blocks.*.trigger_label' => 'nullable|string|max:80',
            'blocks.*.delay' => 'nullable|integer|min:0|max:120',
            'blocks.*.once' => 'nullable|boolean',
            'blocks.*.title' => 'nullable|string|max:200',
            'blocks.*.gap' => 'nullable|integer|min:0|max:80',
            // text
            'blocks.*.format' => 'nullable|string|in:plain,rich',
            // raw html
            'blocks.*.html' => 'nullable|string|max:120000',
            'blocks.*.full_width' => 'nullable|boolean',
            // accordion
            'blocks.*.faqs' => 'nullable|array|max:20',
            'blocks.*.faqs.*.q' => 'nullable|string|max:300',
            'blocks.*.faqs.*.a' => 'nullable|string|max:3000',
            'blocks.*.open_first' => 'nullable|boolean',
            // stats
            'blocks.*.stats' => 'nullable|array|max:8',
            'blocks.*.stats.*.value' => 'nullable|string|max:40',
            'blocks.*.stats.*.label' => 'nullable|string|max:120',
            // logos
            'blocks.*.logos' => 'nullable|array|max:12',
            'blocks.*.logos.*.image' => 'nullable|string|max:2000',
            'blocks.*.logos.*.alt' => 'nullable|string|max:200',
            'blocks.*.logos.*.url' => 'nullable|string|max:2000',
            'blocks.*.grayscale' => 'nullable|boolean',
            'blocks.*.logo_height' => 'nullable|integer|min:16|max:160',
            // pricing
            'blocks.*.plans' => 'nullable|array|max:4',
            'blocks.*.plans.*.name' => 'nullable|string|max:100',
            'blocks.*.plans.*.price' => 'nullable|string|max:40',
            'blocks.*.plans.*.period' => 'nullable|string|max:40',
            'blocks.*.plans.*.description' => 'nullable|string|max:300',
            'blocks.*.plans.*.features' => 'nullable|array|max:12',
            'blocks.*.plans.*.features.*' => 'nullable|string|max:200',
            'blocks.*.plans.*.cta_label' => 'nullable|string|max:60',
            'blocks.*.plans.*.cta_url' => 'nullable|string|max:2000',
            'blocks.*.plans.*.featured' => 'nullable|boolean',
            // cta band
            'blocks.*.secondary_label' => 'nullable|string|max:60',
            'blocks.*.secondary_url' => 'nullable|string|max:2000',
            // gallery
            'blocks.*.images' => 'nullable|array|max:24',
            'blocks.*.images.*.image' => 'nullable|string|max:2000',
            'blocks.*.images.*.alt' => 'nullable|string|max:200',
            // hero
            'blocks.*.headline' => 'nullable|string|max:500',
            'blocks.*.subheadline' => 'nullable|string|max:2000',
            'blocks.*.background_image' => 'nullable|string|max:2000',
            'blocks.*.align' => 'nullable|string|in:center,left',
            // text
            'blocks.*.body' => 'nullable|string|max:20000',
            // image / button / video
            'blocks.*.url' => 'nullable|string|max:2000',
            'blocks.*.alt' => 'nullable|string|max:500',
            'blocks.*.width' => 'nullable|integer|min:1|max:4000',
            'blocks.*.label' => 'nullable|string|max:200',
            'blocks.*.style' => 'nullable|string|in:primary,secondary',
            'blocks.*.caption' => 'nullable|string|max:500',
            // features
            'blocks.*.heading' => 'nullable|string|max:500',
            'blocks.*.columns' => 'nullable|integer|in:1,2,3,4',
            'blocks.*.columns_mobile' => 'nullable|integer|in:1,2',
            'blocks.*.items' => 'nullable|array|max:6',
            'blocks.*.items.*.title' => 'nullable|string|max:200',
            'blocks.*.items.*.text' => 'nullable|string|max:1000',
            // testimonial (legacy single fields + multi-card list)
            'blocks.*.quote' => 'nullable|string|max:2000',
            'blocks.*.author' => 'nullable|string|max:200',
            'blocks.*.role' => 'nullable|string|max:200',
            'blocks.*.avatar' => 'nullable|string|max:2000',
            'blocks.*.layout' => 'nullable|string|in:cards,swiper',
            'blocks.*.card_width' => 'nullable|integer|min:200|max:800',
            'blocks.*.per_row' => 'nullable|integer|min:1|max:4',
            'blocks.*.per_row_mobile' => 'nullable|integer|min:1|max:2',
            'blocks.*.card_padding' => 'nullable|integer|min:0|max:80',
            'blocks.*.testimonials' => 'nullable|array|max:10',
            'blocks.*.testimonials.*.quote' => 'nullable|string|max:2000',
            'blocks.*.testimonials.*.author' => 'nullable|string|max:200',
            'blocks.*.testimonials.*.role' => 'nullable|string|max:200',
            'blocks.*.testimonials.*.avatar' => 'nullable|string|max:2000',
            'blocks.*.testimonials.*.color' => 'nullable|string|max:64',
            'blocks.*.testimonials.*.links' => 'nullable|array|max:5',
            'blocks.*.testimonials.*.links.*.label' => 'nullable|string|max:40',
            'blocks.*.testimonials.*.links.*.url' => 'nullable|string|max:2000',
            'blocks.*.card_style' => 'nullable|string|in:classic,wave',
            'blocks.*.card_bg' => 'nullable|string|max:64',
            'blocks.*.card_text' => 'nullable|string|max:64',
            'blocks.*.quote_color' => 'nullable|string|max:64',
            'blocks.*.wave_color' => 'nullable|string|max:64',
            'blocks.*.wave_text' => 'nullable|string|max:64',
            // spacer
            'blocks.*.height' => 'nullable|integer|min:8|max:240',
            // header
            'blocks.*.logo_text' => 'nullable|string|max:100',
            'blocks.*.logo_image' => 'nullable|string|max:2000',
            'blocks.*.links' => 'nullable|array|max:12',
            'blocks.*.links.*.label' => 'nullable|string|max:100',
            'blocks.*.links.*.url' => 'nullable|string|max:2000',
            'blocks.*.cta_label' => 'nullable|string|max:100',
            'blocks.*.cta_url' => 'nullable|string|max:2000',
            'blocks.*.sticky' => 'nullable|boolean',
            // swiper
            'blocks.*.slides' => 'nullable|array|max:10',
            'blocks.*.slides.*.image' => 'nullable|string|max:2000',
            'blocks.*.slides.*.title' => 'nullable|string|max:200',
            'blocks.*.slides.*.text' => 'nullable|string|max:1000',
            'blocks.*.slides.*.url' => 'nullable|string|max:2000',
            'blocks.*.autoplay' => 'nullable|boolean',
            'blocks.*.slide_height' => 'nullable|integer|min:120|max:900',
            'blocks.*.interval' => 'nullable|integer|min:2|max:15',
            // list
            'blocks.*.list_style' => 'nullable|string|in:bullet,number,check',
            'blocks.*.entries' => 'nullable|array|max:20',
            'blocks.*.entries.*' => 'nullable|string|max:300',
            // footer
            'blocks.*.description' => 'nullable|string|max:1000',
            'blocks.*.theme' => 'nullable|string|in:light,dark',
            'blocks.*.footer_columns' => 'nullable|array|max:4',
            'blocks.*.footer_columns.*.heading' => 'nullable|string|max:100',
            'blocks.*.footer_columns.*.links' => 'nullable|array|max:10',
            'blocks.*.footer_columns.*.links.*.label' => 'nullable|string|max:100',
            'blocks.*.footer_columns.*.links.*.url' => 'nullable|string|max:2000',
            'blocks.*.social' => 'nullable|array|max:8',
            'blocks.*.social.*.label' => 'nullable|string|max:40',
            'blocks.*.social.*.url' => 'nullable|string|max:2000',
            // copyright
            'blocks.*.text' => 'nullable|string|max:300',
            // per-block css (desktop) and mobile overrides
            ...self::cssRules('css'),
            ...self::cssRules('css_mobile'),
        ];

        if ($prefix === 'blocks.*') {
            return $rules;
        }
        $out = [];
        foreach ($rules as $key => $rule) {
            $out[$prefix.substr($key, strlen('blocks.*'))] = $rule;
        }

        return $out;
    }

    /** Block types that hold child blocks. */
    public const CHILD_HOSTS = ['container', 'popup'];

    /** Every block in document order, hosts followed by their children. */
    public static function flatten(array $blocks): array
    {
        $out = [];
        foreach ($blocks as $block) {
            $out[] = $block;
            if (in_array($block['type'] ?? '', self::CHILD_HOSTS, true) && is_array($block['children'] ?? null)) {
                foreach ($block['children'] as $child) {
                    $out[] = $child;
                }
            }
        }

        return $out;
    }

    /** @return array<string, string> */
    private static function cssRules(string $key): array
    {
        $p = "blocks.*.$key";

        return [
            $p => 'nullable|array',
            "$p.hidden" => 'nullable|boolean',
            "$p.background" => 'nullable|string|max:64',
            "$p.color" => 'nullable|string|max:64',
            "$p.text_align" => 'nullable|string|in:left,center,right',
            "$p.font_size" => 'nullable|integer|min:10|max:96',
            "$p.padding_top" => 'nullable|integer|min:0|max:200',
            "$p.padding_right" => 'nullable|integer|min:0|max:200',
            "$p.padding_bottom" => 'nullable|integer|min:0|max:200',
            "$p.padding_left" => 'nullable|integer|min:0|max:200',
            "$p.margin_top" => 'nullable|integer|min:-100|max:200',
            "$p.margin_bottom" => 'nullable|integer|min:-100|max:200',
            "$p.border_radius" => 'nullable|integer|min:0|max:100',
            "$p.border_width" => 'nullable|integer|min:0|max:20',
            "$p.border_color" => 'nullable|string|max:64',
            "$p.max_width" => 'nullable|integer|min:100|max:1400',
            "$p.custom" => 'nullable|string|max:2000',
            "$p.hover" => 'nullable|array',
            "$p.hover.background" => 'nullable|string|max:64',
            "$p.hover.color" => 'nullable|string|max:64',
            "$p.hover.border_color" => 'nullable|string|max:64',
            "$p.hover.scale" => 'nullable|integer|min:80|max:130',
            "$p.hover.lift" => 'nullable|integer|min:0|max:40',
            "$p.hover.opacity" => 'nullable|integer|min:10|max:100',
            "$p.hover.shadow" => 'nullable|string|in:none,sm,md,lg',
            "$p.hover.speed" => 'nullable|integer|min:0|max:1000',
        ];
    }

    /** Declarations for a block's hover state, or '' when it has none. */
    public static function hoverStyle(?array $css): string
    {
        $h = $css['hover'] ?? null;
        if (! is_array($h)) {
            return '';
        }

        $out = [];
        if ($c = self::safeColor($h['background'] ?? null)) $out[] = "background: $c";
        if ($c = self::safeColor($h['color'] ?? null)) $out[] = "color: $c";
        if ($c = self::safeColor($h['border_color'] ?? null)) $out[] = "border-color: $c";

        $transform = [];
        $scale = isset($h['scale']) && is_numeric($h['scale']) ? max(80, min(130, (int) $h['scale'])) : null;
        $lift = isset($h['lift']) && is_numeric($h['lift']) ? max(0, min(40, (int) $h['lift'])) : null;
        if ($lift) $transform[] = 'translateY(-'.$lift.'px)';
        if ($scale !== null && $scale !== 100) $transform[] = 'scale('.($scale / 100).')';
        if ($transform) $out[] = 'transform: '.implode(' ', $transform);

        if (isset($h['opacity']) && is_numeric($h['opacity'])) {
            $o = max(10, min(100, (int) $h['opacity']));
            if ($o !== 100) $out[] = 'opacity: '.($o / 100);
        }

        $shadows = [
            'sm' => '0 2px 8px rgba(15,23,42,0.10)',
            'md' => '0 8px 24px rgba(15,23,42,0.14)',
            'lg' => '0 18px 48px rgba(15,23,42,0.20)',
            'none' => 'none',
        ];
        if (isset($shadows[$h['shadow'] ?? ''])) $out[] = 'box-shadow: '.$shadows[$h['shadow']];

        return implode('; ', $out);
    }

    /** Transition to put on the block itself so its hover state eases in. */
    public static function hoverTransition(?array $css): string
    {
        $h = $css['hover'] ?? null;
        if (! is_array($h) || self::hoverStyle($css) === '') {
            return '';
        }
        $ms = isset($h['speed']) && is_numeric($h['speed']) ? max(0, min(1000, (int) $h['speed'])) : 200;

        return 'transition: background '.$ms.'ms ease, color '.$ms.'ms ease, border-color '.$ms.'ms ease, transform '.$ms.'ms ease, opacity '.$ms.'ms ease, box-shadow '.$ms.'ms ease';
    }

    /** Tags a rich text block may use. Value = attributes kept on that tag. */
    private const RICH_TAGS = [
        'b' => ['style'], 'strong' => ['style'], 'i' => ['style'], 'em' => ['style'],
        'u' => ['style'], 's' => ['style'], 'br' => [], 'p' => ['style'], 'span' => ['style'],
        'a' => ['href', 'style'], 'ul' => ['style'], 'ol' => ['style'], 'li' => ['style'],
        'h2' => ['style'], 'h3' => ['style'], 'h4' => ['style'], 'blockquote' => ['style'],
        'code' => [], 'small' => ['style'],
    ];

    /** Editors emit these; rewrite them to a tag the allow-list keeps. */
    private const RICH_TAG_ALIASES = ['div' => 'p', 'strike' => 's', 'font' => 'span'];

    /** CSS properties a rich text run may carry inline. */
    private const RICH_STYLE_PROPS = ['color', 'background-color', 'text-align'];

    /**
     * Reduce author-supplied HTML to a safe subset: unknown tags are unwrapped,
     * every attribute is dropped except a validated href, and script-like
     * content is discarded outright.
     */
    public static function richText(?string $html): string
    {
        $html = trim((string) $html);
        if ($html === '') {
            return '';
        }

        $doc = new \DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML(
            '<?xml encoding="utf-8" ?><div id="lp-rich-root">'.$html.'</div>',
            LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD
        );
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        $root = $doc->getElementById('lp-rich-root');
        if (! $root) {
            return e($html);
        }

        self::cleanRichNode($root);

        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $doc->saveHTML($child);
        }

        return trim($out);
    }

    private static function cleanRichNode(\DOMNode $node): void
    {
        foreach (iterator_to_array($node->childNodes) as $child) {
            if ($child instanceof \DOMText) {
                continue;
            }
            if (! $child instanceof \DOMElement) {
                $node->removeChild($child); // comments, CDATA, processing instructions

                continue;
            }

            $tag = strtolower($child->tagName);

            if (isset(self::RICH_TAG_ALIASES[$tag])) {
                $child = self::renameElement($child, self::RICH_TAG_ALIASES[$tag]);
                $tag = strtolower($child->tagName);
            }

            self::cleanRichNode($child);

            if (in_array($tag, ['script', 'style', 'iframe', 'object', 'embed', 'form'], true)) {
                $node->removeChild($child);

                continue;
            }

            if (! array_key_exists($tag, self::RICH_TAGS)) {
                // Unwrap: keep the words, drop the tag.
                while ($child->firstChild) {
                    $node->insertBefore($child->firstChild, $child);
                }
                $node->removeChild($child);

                continue;
            }

            $keep = self::RICH_TAGS[$tag];
            foreach (iterator_to_array($child->attributes) as $attr) {
                if (! in_array(strtolower($attr->name), $keep, true)) {
                    $child->removeAttribute($attr->name);
                }
            }

            if ($child->hasAttribute('style')) {
                $style = self::richStyle($child->getAttribute('style'));
                if ($style === '') {
                    $child->removeAttribute('style');
                } else {
                    $child->setAttribute('style', $style);
                }
            }

            if ($tag === 'a') {
                $href = self::safeUrl($child->getAttribute('href'));
                if ($href === null) {
                    $child->removeAttribute('href');
                } else {
                    $child->setAttribute('href', $href);
                    if (preg_match('#^(https?:)?//#i', $href)) {
                        $child->setAttribute('target', '_blank');
                        $child->setAttribute('rel', 'noopener nofollow');
                    }
                }
            }
        }
    }

    /** Replace an element with one of another tag, keeping its children and attributes. */
    private static function renameElement(\DOMElement $el, string $tag): \DOMElement
    {
        $new = $el->ownerDocument->createElement($tag);
        foreach (iterator_to_array($el->attributes) as $attr) {
            $new->setAttribute($attr->name, $attr->value);
        }
        while ($el->firstChild) {
            $new->appendChild($el->firstChild);
        }
        $el->parentNode->replaceChild($new, $el);

        return $new;
    }

    /** Keep only the inline CSS a rich text run is allowed to carry. */
    private static function richStyle(string $style): string
    {
        $out = [];
        foreach (explode(';', $style) as $decl) {
            $parts = explode(':', $decl, 2);
            if (count($parts) !== 2) {
                continue;
            }
            $prop = strtolower(trim($parts[0]));
            $val = trim($parts[1]);
            if (! in_array($prop, self::RICH_STYLE_PROPS, true)) {
                continue;
            }
            if ($prop === 'text-align') {
                if (in_array(strtolower($val), ['left', 'center', 'right', 'justify'], true)) {
                    $out[] = $prop.': '.strtolower($val);
                }

                continue;
            }
            if (self::safeColor($val) !== null) {
                $out[] = $prop.': '.$val;
            }
        }

        return implode('; ', $out);
    }

    /** A CSS colour value if it looks like one (hex, rgb(), hsl(), keyword), else null. */
    public static function safeColor(?string $value): ?string
    {
        $value = trim((string) $value);

        return preg_match('/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20}|transparent)$/i', $value) ? $value : null;
    }

    /** Inline CSS custom properties for a testimonial block's card colours. */
    public static function testimonialColorVars(array $block): string
    {
        $vars = [];
        foreach (['card_bg' => '--tc-bg', 'card_text' => '--tc-text', 'quote_color' => '--tc-quote', 'wave_color' => '--tc-wave', 'wave_text' => '--tc-wave-text'] as $key => $var) {
            if ($c = self::safeColor($block[$key] ?? null)) {
                $vars[] = "$var: $c";
            }
        }

        return implode(';', $vars);
    }

    /** Inline SVG for a social network guessed from a link label. */
    public static function socialIcon(string $label): string
    {
        $l = strtolower($label);
        $a = 'width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"';
        if (str_contains($l, 'facebook')) {
            return "<svg $a><path d=\"M14 8h3V4h-3c-2.8 0-5 2.2-5 5v2H6v4h3v7h4v-7h3l1-4h-4V9c0-.6.4-1 1-1z\"/></svg>";
        }
        if (str_contains($l, 'twitter') || $l === 'x') {
            return "<svg $a><path d=\"M18.2 2h3.4l-7.4 8.5L23 22h-6.8l-5.3-6.9L4.8 22H1.4l7.9-9.1L1 2h7l4.8 6.3L18.2 2zm-1.2 18h1.9L7.1 4H5.1l11.9 16z\"/></svg>";
        }
        if (str_contains($l, 'linkedin')) {
            return "<svg $a><path d=\"M6.9 8.5H3.2V21h3.7V8.5zM5 3a2.1 2.1 0 100 4.3A2.1 2.1 0 005 3zm16 11.2c0-3.6-1.9-5.3-4.5-5.3-2 0-2.9 1.1-3.4 1.9V8.5H9.4V21h3.7v-6.9c0-1.8.3-3.6 2.6-3.6 2.2 0 2.2 2.1 2.2 3.7V21H21v-6.8z\"/></svg>";
        }
        if (str_contains($l, 'instagram')) {
            return "<svg $a><path d=\"M12 7a5 5 0 100 10 5 5 0 000-10zm0 8.2a3.2 3.2 0 110-6.4 3.2 3.2 0 010 6.4zM17.3 5.5a1.2 1.2 0 100 2.4 1.2 1.2 0 000-2.4zM21 8.3c-.1-1.6-.4-3-1.6-4.2S16.8 2.6 15.2 2.5c-1.7-.1-6.7-.1-8.4 0-1.6.1-3 .4-4.2 1.6S1.1 6.7 1 8.3c-.1 1.7-.1 6.7 0 8.4.1 1.6.4 3 1.6 4.2s2.6 1.5 4.2 1.6c1.7.1 6.7.1 8.4 0 1.6-.1 3-.4 4.2-1.6s1.5-2.6 1.6-4.2c.1-1.7.1-6.7 0-8.4zm-2.2 10.2c-.3.9-1 1.5-1.9 1.9-1.3.5-4.4.4-5.9.4s-4.6.1-5.9-.4c-.9-.3-1.5-1-1.9-1.9-.5-1.3-.4-4.4-.4-5.9s-.1-4.6.4-5.9c.3-.9 1-1.5 1.9-1.9 1.3-.5 4.4-.4 5.9-.4s4.6-.1 5.9.4c.9.3 1.5 1 1.9 1.9.5 1.3.4 4.4.4 5.9s.1 4.6-.4 5.9z\"/></svg>";
        }
        if (str_contains($l, 'youtube')) {
            return "<svg $a><path d=\"M23 7.2a2.9 2.9 0 00-2-2C19.2 4.7 12 4.7 12 4.7s-7.2 0-9 .5a2.9 2.9 0 00-2 2C.5 9 .5 12 .5 12s0 3 .5 4.8a2.9 2.9 0 002 2c1.8.5 9 .5 9 .5s7.2 0 9-.5a2.9 2.9 0 002-2c.5-1.8.5-4.8.5-4.8s0-3-.5-4.8zM9.7 15.1V8.9l6 3.1-6 3.1z\"/></svg>";
        }

        return "<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" aria-hidden=\"true\"><path d=\"M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1\"/><path d=\"M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1\"/></svg>";
    }

    /**
     * Testimonial items for a block. Older pages stored a single quote on the
     * block itself; newer ones carry a `testimonials` list.
     *
     * @return list<array{quote: string, author: string, role: string, avatar: string, color: ?string, links: list<array>}>
     */
    public static function testimonialItems(array $block): array
    {
        $raw = is_array($block['testimonials'] ?? null) && $block['testimonials'] !== []
            ? $block['testimonials']
            : [['quote' => $block['quote'] ?? '', 'author' => $block['author'] ?? '', 'role' => $block['role'] ?? '', 'avatar' => $block['avatar'] ?? '']];

        $items = [];
        foreach ($raw as $t) {
            $item = [
                'quote' => trim((string) ($t['quote'] ?? '')),
                'author' => trim((string) ($t['author'] ?? '')),
                'role' => trim((string) ($t['role'] ?? '')),
                'avatar' => trim((string) ($t['avatar'] ?? '')),
                'color' => self::safeColor($t['color'] ?? null),
                'links' => array_values(array_filter(
                    is_array($t['links'] ?? null) ? $t['links'] : [],
                    fn ($l) => is_array($l) && ! empty($l['label']) && self::safeUrl($l['url'] ?? null)
                )),
            ];
            if ($item['quote'] !== '' || $item['author'] !== '') {
                $items[] = $item;
            }
        }

        return $items;
    }

    /** Copyright text with the {year} token replaced. */
    public static function copyrightText(?string $text): string
    {
        $text = trim((string) $text);
        if ($text === '') {
            $text = '© {year} All rights reserved.';
        }

        return str_replace(['{year}', '{YEAR}'], date('Y'), $text);
    }

    /** DOM id for a block wrapper; only safe characters survive. */
    public static function domId(array $block): string
    {
        return 'lp-b-'.(preg_replace('/[^a-z0-9_-]/i', '', (string) ($block['id'] ?? '')) ?: 'x');
    }

    /**
     * Stylesheet with every block's mobile overrides. Inline desktop styles
     * would otherwise win, so each declaration is marked !important.
     */
    /** Hover rules for every block that defines one. */
    public static function hoverStylesheet(array $blocks): string
    {
        $rules = [];
        foreach (self::flatten($blocks) as $block) {
            $decl = self::hoverStyle($block['css'] ?? null);
            if ($decl === '') {
                continue;
            }
            $id = '#'.self::domId($block);
            $rules[] = $id.'{'.self::hoverTransition($block['css'] ?? null).'}';
            $rules[] = $id.':hover,'.$id.':focus-within{'.$decl.'}';
        }

        return implode('', $rules);
    }

    public static function mobileStylesheet(array $blocks): string
    {
        $rules = [];
        foreach (self::flatten($blocks) as $block) {
            $decl = self::inlineStyle($block['css_mobile'] ?? null);
            if ($decl === '') {
                continue;
            }
            $important = implode(';', array_map(
                fn ($d) => trim($d) === '' ? '' : preg_replace('/\s*!important\s*$/i', '', trim($d)).' !important',
                explode(';', $decl)
            ));
            $rules[] = '#'.self::domId($block).'{'.$important.'}';
        }
        if ($rules === []) {
            return '';
        }

        return '@media (max-width: 720px){'.implode('', $rules).'}';
    }

    /**
     * Build the inline style for a block wrapper from its `css` settings.
     * Colours are limited to hex / rgb() / named tokens; custom declarations are
     * stripped of anything that could break out of the attribute or load code.
     */
    public static function inlineStyle(?array $css): string
    {
        if (! $css) {
            return '';
        }
        $out = [];
        $color = fn ($v) => is_string($v) && preg_match('/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20}|transparent)$/i', trim($v)) ? trim($v) : null;
        $int = fn ($v, $min, $max) => is_numeric($v) ? max($min, min($max, (int) $v)) : null;

        if ($c = $color($css['background'] ?? null)) $out[] = "background:$c";
        if ($c = $color($css['color'] ?? null)) $out[] = "color:$c";
        if (in_array($css['text_align'] ?? null, ['left', 'center', 'right'], true)) $out[] = 'text-align:'.$css['text_align'];
        if (($v = $int($css['font_size'] ?? null, 10, 96)) !== null) $out[] = "font-size:{$v}px";
        foreach (['top', 'right', 'bottom', 'left'] as $side) {
            if (($v = $int($css["padding_$side"] ?? null, 0, 200)) !== null) $out[] = "padding-$side:{$v}px";
        }
        foreach (['top', 'bottom'] as $side) {
            if (($v = $int($css["margin_$side"] ?? null, -100, 200)) !== null) $out[] = "margin-$side:{$v}px";
        }
        if (($v = $int($css['border_radius'] ?? null, 0, 100)) !== null) $out[] = "border-radius:{$v}px";
        if (($v = $int($css['border_width'] ?? null, 0, 20)) !== null && $v > 0) {
            $out[] = "border:{$v}px solid ".($color($css['border_color'] ?? null) ?: 'currentColor');
        }
        if (($v = $int($css['max_width'] ?? null, 100, 1400)) !== null) {
            $out[] = "max-width:{$v}px";
            $out[] = 'margin-left:auto';
            $out[] = 'margin-right:auto';
        }
        if (! empty($css['custom']) && is_string($css['custom'])) {
            $custom = preg_replace('/[<>{}]/', '', $css['custom']);
            $custom = preg_replace('/(expression|behavior|@import|javascript:|-moz-binding)/i', '', $custom);
            $custom = trim(preg_replace('/\s+/', ' ', $custom), " ;\t\n");
            if ($custom !== '') $out[] = $custom;
        }

        return implode(';', $out);
    }

    /**
     * Only allow link targets a landing page should ever point at.
     * Returns null for javascript:, data: and other unexpected schemes.
     */
    public static function safeUrl(?string $url): ?string
    {
        $url = trim((string) $url);
        if ($url === '') {
            return null;
        }
        if (preg_match('#^(https?:)?//#i', $url) || preg_match('#^(mailto:|tel:|/|\#)#i', $url)) {
            return $url;
        }

        return null;
    }

    /**
     * Turn a YouTube or Vimeo page URL into an embeddable player URL.
     * Anything else returns null so the renderer never embeds arbitrary hosts.
     */
    public static function videoEmbedUrl(?string $url): ?string
    {
        $url = trim((string) $url);
        if ($url === '') {
            return null;
        }

        $parts = parse_url($url);
        $host = strtolower($parts['host'] ?? '');
        $host = preg_replace('/^www\./', '', $host) ?? $host;
        $path = $parts['path'] ?? '';
        parse_str($parts['query'] ?? '', $query);

        $id = null;
        if ($host === 'youtu.be') {
            $id = trim($path, '/');
        } elseif (in_array($host, ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'], true)) {
            if (preg_match('#^/(?:embed|shorts|live)/([A-Za-z0-9_-]{6,})#', $path, $m)) {
                $id = $m[1];
            } elseif (isset($query['v'])) {
                $id = (string) $query['v'];
            }
        }
        if ($id !== null && preg_match('/^[A-Za-z0-9_-]{6,}$/', $id)) {
            return 'https://www.youtube-nocookie.com/embed/'.$id;
        }

        if (in_array($host, ['vimeo.com', 'player.vimeo.com'], true)
            && preg_match('#/(?:video/)?(\d{5,})#', $path, $m)) {
            return 'https://player.vimeo.com/video/'.$m[1];
        }

        return null;
    }
}
