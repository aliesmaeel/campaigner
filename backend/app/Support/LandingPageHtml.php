<?php

namespace App\Support;

/**
 * Sanitizer for the `html` block, which holds markup pasted or imported by the
 * page author. The design has to survive, so tags, classes, inline styles and
 * <style> blocks are all kept — only things that can run code are removed:
 * scripts, event handlers and script-like URLs.
 *
 * A block's stylesheet is rewritten so every selector is scoped to that block's
 * wrapper. Without that, an imported `body { … }` rule would repaint the whole
 * page (and, in the builder, the editor's own chrome).
 *
 * The mirror of this lives in frontend/src/components/htmlBlock.js, which the
 * editor preview uses. Keep the two allow-lists in step.
 */
class LandingPageHtml
{
    /** Tags kept as they are. Anything else is unwrapped, keeping its text. */
    private const TAGS = 'a,abbr,address,area,article,aside,audio,b,bdi,bdo,blockquote,br,button,canvas,caption,cite,code,col,colgroup,data,datalist,dd,del,details,dfn,dialog,div,dl,dt,em,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hgroup,hr,i,iframe,img,input,ins,kbd,label,legend,li,main,mark,menu,meter,nav,ol,optgroup,option,output,p,picture,pre,progress,q,rp,rt,ruby,s,samp,search,section,select,small,source,span,strong,style,sub,summary,sup,table,tbody,td,textarea,tfoot,th,thead,time,tr,track,u,ul,var,video,wbr';

    /** SVG tags, in their canonical casing — the HTML parser lower-cases them. */
    private const SVG_TAGS = 'svg,path,g,circle,ellipse,rect,line,polyline,polygon,defs,use,symbol,text,tspan,textPath,title,desc,linearGradient,radialGradient,stop,clipPath,mask,pattern,filter,feBlend,feColorMatrix,feComposite,feFlood,feGaussianBlur,feMerge,feMergeNode,feOffset,marker,animate,animateTransform';

    /** Tags dropped together with everything inside them. */
    private const DROP_TAGS = 'script,noscript,template,object,embed,applet,base,meta,link,param,frame,frameset,portal,slot,map';

    /** Attributes kept on any tag. `data-*` and `aria-*` are always kept. */
    private const ATTRS = 'class,id,style,title,dir,lang,role,alt,src,srcset,sizes,href,hreflang,target,rel,download,type,name,value,placeholder,for,width,height,loading,decoding,colspan,rowspan,headers,scope,span,disabled,readonly,required,checked,selected,multiple,min,max,step,rows,cols,maxlength,pattern,action,method,enctype,autocomplete,controls,loop,muted,playsinline,poster,preload,kind,srclang,label,default,allow,allowfullscreen,frameborder,scrolling,referrerpolicy,open,datetime,cite,start,reversed,high,low,optimum,coords,shape,accept,list,wrap,tabindex,hidden,align,valign,bgcolor,color,face,size,border,cellpadding,cellspacing';

    /** SVG presentation attributes, in their canonical casing. */
    private const SVG_ATTRS = 'viewBox,xmlns,xmlns:xlink,xlink:href,d,fill,fill-rule,fill-opacity,stroke,stroke-width,stroke-linecap,stroke-linejoin,stroke-dasharray,stroke-dashoffset,stroke-opacity,stroke-miterlimit,clip-rule,clip-path,mask,filter,opacity,transform,cx,cy,r,rx,ry,x,y,x1,y1,x2,y2,dx,dy,points,offset,stop-color,stop-opacity,gradientUnits,gradientTransform,patternUnits,patternContentUnits,maskUnits,markerWidth,markerHeight,refX,refY,orient,preserveAspectRatio,text-anchor,dominant-baseline,font-size,font-family,font-weight,letter-spacing,vector-effect,stdDeviation,in,in2,result,mode,values,begin,dur,repeatCount,from,to,attributeName,pathLength';

    /** Attributes whose value has to pass the URL check. */
    private const URL_ATTRS = ['src', 'href', 'action', 'poster', 'formaction', 'xlink:href', 'cite'];

    /** CSS that can run code or pull in a stylesheet; a rule containing any of it is dropped. */
    private const CSS_BLOCKLIST = ['javascript:', 'vbscript:', 'expression(', '-moz-binding', 'behavior:', '@import'];

    /** The CSS class a block's stylesheet is scoped to, e.g. `.lp-html-hero-a1b2c3`. */
    public static function scopeClass(array $block): string
    {
        return '.lp-html-'.(preg_replace('/[^a-z0-9_-]/i', '', (string) ($block['id'] ?? '')) ?: 'x');
    }

    /**
     * Reduce author HTML to markup that cannot run code.
     *
     * @param  string  $scope  CSS selector every <style> rule is scoped to ('' keeps them global).
     */
    public static function sanitize(?string $html, string $scope = ''): string
    {
        $html = self::fragment($html);
        if ($html === '') {
            return '';
        }

        $doc = new \DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML(
            '<?xml encoding="utf-8" ?><div id="lp-html-root">'.$html.'</div>',
            LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD
        );
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        $root = $doc->getElementById('lp-html-root');
        if (! $root) {
            return '';
        }

        self::cleanNode($root, $scope);

        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $doc->saveHTML($child);
        }

        return trim($out);
    }

    /**
     * A whole document pasted into a block keeps only its <style> tags and body.
     * The editor normally does this before saving; this is the fallback for
     * anything that reaches the API another way.
     */
    private static function fragment(?string $html): string
    {
        $html = trim((string) $html);
        if ($html === '' || ! preg_match('#<body\b[^>]*>(.*)</body>#is', $html, $body)) {
            return $html;
        }

        $head = '';
        if (preg_match('#<head\b[^>]*>(.*)</head>#is', $html, $h)
            && preg_match_all('#<style\b[^>]*>.*?</style>#is', $h[1], $styles)) {
            $head = implode('', $styles[0]);
        }

        return trim($head.$body[1]);
    }

    private static function cleanNode(\DOMNode $node, string $scope): void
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

            if (in_array($tag, explode(',', self::DROP_TAGS), true)) {
                $node->removeChild($child);

                continue;
            }

            if ($tag === 'style') {
                self::cleanStyleElement($child, $scope);

                continue;
            }

            self::cleanNode($child, $scope);

            $tags = self::tagMap();
            if (! isset($tags[$tag])) {
                // Unwrap: keep the content, drop the tag.
                while ($child->firstChild) {
                    $node->insertBefore($child->firstChild, $child);
                }
                $node->removeChild($child);

                continue;
            }

            if ($tags[$tag] !== $child->tagName) {
                $child = self::rename($child, $tags[$tag]);
            }

            self::cleanAttributes($child);
        }
    }

    /** Replace a <style> element's contents with its scoped, filtered stylesheet. */
    private static function cleanStyleElement(\DOMElement $el, string $scope): void
    {
        $css = self::scopeCss($el->textContent, $scope);
        if ($css === '') {
            $el->parentNode->removeChild($el);

            return;
        }
        foreach (iterator_to_array($el->attributes) as $attr) {
            $el->removeAttribute($attr->name);
        }
        while ($el->firstChild) {
            $el->removeChild($el->firstChild);
        }
        $el->appendChild($el->ownerDocument->createTextNode($css));
    }

    private static function cleanAttributes(\DOMElement $el): void
    {
        $allowed = self::attrMap();

        foreach (iterator_to_array($el->attributes) as $attr) {
            $name = strtolower($attr->name);
            if (str_starts_with($name, 'data-') || str_starts_with($name, 'aria-')) {
                continue;
            }
            if (! isset($allowed[$name])) {
                $el->removeAttribute($attr->name); // on*, srcdoc, and anything else unknown

                continue;
            }

            $value = $attr->value;
            if (in_array($name, self::URL_ATTRS, true)) {
                $value = self::safeUrl($value);
            } elseif ($name === 'srcset') {
                $value = self::safeSrcset($value);
            } elseif ($name === 'style') {
                $value = self::cleanDeclarations($value);
            }

            if ($value === null || $value === '') {
                $el->removeAttribute($attr->name);

                continue;
            }
            if ($allowed[$name] !== $attr->name || $value !== $attr->value) {
                $el->removeAttribute($attr->name);
                $el->setAttribute($allowed[$name], $value);
            }
        }

        if (strtolower($el->tagName) === 'a' && $el->getAttribute('target') === '_blank') {
            $el->setAttribute('rel', 'noopener');
        }
    }

    /** Replace an element with one of another tag, keeping its children and attributes. */
    private static function rename(\DOMElement $el, string $tag): \DOMElement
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

    /**
     * Link and asset targets. Relative and protocol-relative URLs pass; of the
     * schemes, only http(s), mailto, tel and inline images do.
     */
    public static function safeUrl(?string $url): ?string
    {
        $url = preg_replace('/[\x00-\x1f\x7f]+/', '', trim((string) $url)) ?? '';
        if ($url === '') {
            return null;
        }
        if (preg_match('#^data:image/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]#i', $url)) {
            return $url;
        }
        if (preg_match('/^[a-z][a-z0-9+.\-]*:/i', $url)) {
            return preg_match('#^(https?|mailto|tel):#i', $url) ? $url : null;
        }

        return $url; // relative, //host, ?query, #anchor
    }

    /** Keep only the candidates of a srcset whose URL passes. */
    private static function safeSrcset(string $value): ?string
    {
        $kept = [];
        foreach (explode(',', $value) as $candidate) {
            $parts = preg_split('/\s+/', trim($candidate), 2);
            $url = self::safeUrl($parts[0] ?? '');
            if ($url !== null) {
                $kept[] = trim($url.' '.($parts[1] ?? ''));
            }
        }

        return $kept === [] ? null : implode(', ', $kept);
    }

    /**
     * Scope a stylesheet to `$scope` so its rules cannot reach outside the block.
     * Declarations are left alone; a rule holding anything from the blocklist is
     * dropped whole rather than picked apart.
     */
    public static function scopeCss(?string $css, string $scope): string
    {
        $css = preg_replace('#/\*.*?\*/#s', '', (string) $css) ?? '';

        return trim($css) === '' ? '' : self::scopeRules($css, trim($scope));
    }

    private static function scopeRules(string $css, string $scope): string
    {
        $out = '';
        $len = strlen($css);
        $i = 0;

        while ($i < $len) {
            $brace = strpos($css, '{', $i);
            if ($brace === false) {
                break;
            }
            $semi = strpos($css, ';', $i);
            if ($semi !== false && $semi < $brace) {
                $i = $semi + 1; // an at-statement such as @import or @charset

                continue;
            }

            $prelude = trim(substr($css, $i, $brace - $i));
            $end = $len;
            $body = self::blockBody($css, $brace, $end);
            $i = $end;

            if ($prelude === '') {
                continue;
            }

            if ($prelude[0] === '@') {
                $name = strtolower(preg_split('/[\s(]/', ltrim($prelude, '@'), 2)[0] ?? '');
                if (in_array($name, ['media', 'supports', 'layer', 'container', 'scope'], true)) {
                    $inner = self::scopeRules($body, $scope);
                    if (trim($inner) !== '') {
                        $out .= $prelude.'{'.$inner.'}';
                    }
                } elseif (preg_match('/^(-[a-z]+-)?(keyframes|font-face|page|property|counter-style|font-feature-values)$/', $name)) {
                    $clean = self::cleanDeclarations($body);
                    if ($clean !== '') {
                        $out .= $prelude.'{'.$clean.'}';
                    }
                }

                continue; // anything else at-rule is dropped
            }

            $clean = self::cleanDeclarations($body);
            if ($clean === '') {
                continue;
            }
            $selector = self::scopeSelector($prelude, $scope);
            if ($selector !== '') {
                $out .= $selector.'{'.$clean.'}';
            }
        }

        return $out;
    }

    /** The text between the brace at `$open` and its match; `$end` lands past the closing brace. */
    private static function blockBody(string $css, int $open, int &$end): string
    {
        $depth = 0;
        $len = strlen($css);
        $quote = null;

        for ($i = $open; $i < $len; $i++) {
            $ch = $css[$i];
            if ($quote !== null) {
                if ($ch === '\\') {
                    $i++;
                } elseif ($ch === $quote) {
                    $quote = null;
                }

                continue;
            }
            if ($ch === '"' || $ch === "'") {
                $quote = $ch;
            } elseif ($ch === '{') {
                $depth++;
            } elseif ($ch === '}') {
                $depth--;
                if ($depth === 0) {
                    $end = $i + 1;

                    return substr($css, $open + 1, $i - $open - 1);
                }
            }
        }

        $end = $len;

        return substr($css, $open + 1);
    }

    /** Prefix every selector in a comma-separated list with the block's scope. */
    private static function scopeSelector(string $selectors, string $scope): string
    {
        if ($scope === '') {
            return $selectors;
        }

        $out = [];
        foreach (self::splitTopLevel($selectors) as $selector) {
            $selector = trim($selector);
            if ($selector === '' || str_starts_with($selector, '@')) {
                continue;
            }
            // html / body / :root all mean "the block wrapper" once scoped.
            if (preg_match('/^(html|body|:root)/i', $selector, $m)) {
                $rest = substr($selector, strlen($m[1]));
                if ($rest === '') {
                    $out[] = $scope;

                    continue;
                }
                if (preg_match('/^[\s>+~]/', $rest)) {
                    $out[] = $scope.' '.trim($rest);

                    continue;
                }
                if (preg_match('/^[.#:\[]/', $rest)) {
                    $out[] = $scope.$rest;

                    continue;
                }
            }
            $out[] = $scope.' '.$selector;
        }

        return implode(',', $out);
    }

    /** Split on commas that are not inside brackets, parentheses or quotes. */
    private static function splitTopLevel(string $value): array
    {
        $parts = [];
        $buffer = '';
        $depth = 0;
        $quote = null;
        $len = strlen($value);

        for ($i = 0; $i < $len; $i++) {
            $ch = $value[$i];
            if ($quote !== null) {
                $buffer .= $ch;
                if ($ch === '\\' && $i + 1 < $len) {
                    $buffer .= $value[++$i];
                } elseif ($ch === $quote) {
                    $quote = null;
                }

                continue;
            }
            if ($ch === '"' || $ch === "'") {
                $quote = $ch;
            } elseif ($ch === '(' || $ch === '[') {
                $depth++;
            } elseif ($ch === ')' || $ch === ']') {
                $depth = max(0, $depth - 1);
            } elseif ($ch === ',' && $depth === 0) {
                $parts[] = $buffer;
                $buffer = '';

                continue;
            }
            $buffer .= $ch;
        }
        $parts[] = $buffer;

        return $parts;
    }

    /** Declarations as written, or '' when any of them could run code. */
    private static function cleanDeclarations(string $css): string
    {
        $css = preg_replace('#/\*.*?\*/#s', '', $css) ?? $css;
        $probe = strtolower(preg_replace('/[\s\\\\]+/', '', $css) ?? '');
        foreach (self::CSS_BLOCKLIST as $bad) {
            if (str_contains($probe, $bad)) {
                return '';
            }
        }

        return trim($css);
    }

    /** Lower-cased tag name => the casing it is written back as. */
    private static function tagMap(): array
    {
        static $map = null;
        if ($map === null) {
            $map = [];
            foreach (explode(',', self::TAGS.','.self::SVG_TAGS) as $tag) {
                $map[strtolower($tag)] = $tag;
            }
        }

        return $map;
    }

    /** Lower-cased attribute name => the casing it is written back as. */
    private static function attrMap(): array
    {
        static $map = null;
        if ($map === null) {
            $map = [];
            foreach (explode(',', self::ATTRS.','.self::SVG_ATTRS) as $attr) {
                $map[strtolower($attr)] = $attr;
            }
        }

        return $map;
    }
}
