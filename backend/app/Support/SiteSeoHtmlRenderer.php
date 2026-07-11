<?php

namespace App\Support;

use App\Models\SiteSeoPage;
use DOMDocument;
use DOMXPath;
use RuntimeException;

class SiteSeoHtmlRenderer
{
    public static function buildPath(): string
    {
        $configured = (string) config('services.frontend.build_path', '../frontend/build');

        return realpath(base_path($configured)) ?: base_path($configured);
    }

    public static function templatePath(): string
    {
        return self::buildPath() . DIRECTORY_SEPARATOR . 'index.html';
    }

    public static function outputPathForRoute(string $path): string
    {
        $buildPath = self::buildPath();

        if ($path === '/') {
            return $buildPath . DIRECTORY_SEPARATOR . 'index.html';
        }

        return $buildPath . $path . DIRECTORY_SEPARATOR . 'index.html';
    }

    /**
     * @return list<string> Written file paths.
     */
    public static function renderAll(): array
    {
        $templatePath = self::templatePath();
        if (!is_file($templatePath)) {
            throw new RuntimeException("Frontend build index.html not found at: {$templatePath}");
        }

        $template = file_get_contents($templatePath);
        if ($template === false) {
            throw new RuntimeException("Unable to read frontend build index.html at: {$templatePath}");
        }

        $paths = SiteSeoPage::query()->orderBy('path')->pluck('path')->all();
        $written = [];

        foreach ($paths as $path) {
            $written[] = self::renderPath($path, $template);
        }

        return $written;
    }

    public static function renderPath(string $path, ?string $template = null): string
    {
        if ($template === null) {
            $templatePath = self::templatePath();
            if (!is_file($templatePath)) {
                throw new RuntimeException("Frontend build index.html not found at: {$templatePath}");
            }

            $template = file_get_contents($templatePath);
            if ($template === false) {
                throw new RuntimeException("Unable to read frontend build index.html at: {$templatePath}");
            }
        }

        $seo = SiteSeoPresenter::resolveForPath($path);
        $html = self::injectSeo($template, $seo);
        $output = self::outputPathForRoute($path);
        $directory = dirname($output);

        if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
            throw new RuntimeException("Unable to create directory: {$directory}");
        }

        if (file_put_contents($output, $html) === false) {
            throw new RuntimeException("Unable to write SEO HTML to: {$output}");
        }

        return $output;
    }

    public static function tryRenderAll(): void
    {
        try {
            self::renderAll();
        } catch (\Throwable $exception) {
            report($exception);
        }
    }

    private static function injectSeo(string $html, array $seo): string
    {
        $dom = new DOMDocument('1.0', 'UTF-8');
        $dom->preserveWhiteSpace = false;
        $dom->formatOutput = false;

        libxml_use_internal_errors(true);
        $loaded = $dom->loadHTML($html, LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        libxml_clear_errors();

        if (!$loaded) {
            throw new RuntimeException('Unable to parse frontend index.html for SEO injection.');
        }

        $xpath = new DOMXPath($dom);
        $head = $xpath->query('//head')->item(0);
        if ($head === null) {
            throw new RuntimeException('Frontend index.html is missing a <head> element.');
        }

        self::setTitle($dom, $xpath, (string) $seo['page_title']);
        self::setMetaName($dom, $xpath, $head, 'description', (string) $seo['description']);
        self::setMetaName($dom, $xpath, $head, 'keywords', (string) $seo['keywords']);
        self::setMetaName($dom, $xpath, $head, 'robots', (string) $seo['robots']);
        self::setCanonical($dom, $xpath, $head, (string) $seo['canonical_url']);

        self::setMetaProperty($dom, $xpath, $head, 'og:site_name', (string) $seo['site_name']);
        self::setMetaProperty($dom, $xpath, $head, 'og:type', (string) $seo['og_type']);
        self::setMetaProperty($dom, $xpath, $head, 'og:url', (string) $seo['canonical_url']);
        self::setMetaProperty($dom, $xpath, $head, 'og:title', (string) $seo['page_title']);
        self::setMetaProperty($dom, $xpath, $head, 'og:description', (string) $seo['description']);
        self::setMetaProperty($dom, $xpath, $head, 'og:image', (string) $seo['image']);

        self::setMetaName($dom, $xpath, $head, 'twitter:card', 'summary_large_image');
        self::setMetaName($dom, $xpath, $head, 'twitter:title', (string) $seo['page_title']);
        self::setMetaName($dom, $xpath, $head, 'twitter:description', (string) $seo['description']);
        self::setMetaName($dom, $xpath, $head, 'twitter:image', (string) $seo['image']);

        $output = $dom->saveHTML();
        if ($output === false) {
            throw new RuntimeException('Unable to serialize SEO HTML.');
        }

        return $output;
    }

    private static function setTitle(DOMDocument $dom, DOMXPath $xpath, string $content): void
    {
        $title = $xpath->query('//title')->item(0);
        if ($title === null) {
            $head = $xpath->query('//head')->item(0);
            if ($head === null) {
                return;
            }

            $title = $dom->createElement('title');
            $head->appendChild($title);
        }

        while ($title->firstChild) {
            $title->removeChild($title->firstChild);
        }

        $title->appendChild($dom->createTextNode($content));
    }

    private static function setMetaName(
        DOMDocument $dom,
        DOMXPath $xpath,
        \DOMNode $head,
        string $name,
        string $content
    ): void {
        self::setMeta($dom, $xpath, $head, 'name', $name, $content);
    }

    private static function setMetaProperty(
        DOMDocument $dom,
        DOMXPath $xpath,
        \DOMNode $head,
        string $property,
        string $content
    ): void {
        self::setMeta($dom, $xpath, $head, 'property', $property, $content);
    }

    private static function setMeta(
        DOMDocument $dom,
        DOMXPath $xpath,
        \DOMNode $head,
        string $attr,
        string $key,
        string $content
    ): void {
        $escapedKey = htmlspecialchars($key, ENT_QUOTES);
        $node = $xpath->query("//meta[@{$attr}='{$escapedKey}']")->item(0);

        if ($node === null) {
            $node = $dom->createElement('meta');
            $node->setAttribute($attr, $key);
            $head->appendChild($node);
        }

        $node->setAttribute('content', $content);
    }

    private static function setCanonical(
        DOMDocument $dom,
        DOMXPath $xpath,
        \DOMNode $head,
        string $href
    ): void {
        $link = $xpath->query("//link[@rel='canonical']")->item(0);

        if ($link === null) {
            $link = $dom->createElement('link');
            $link->setAttribute('rel', 'canonical');
            $head->appendChild($link);
        }

        $link->setAttribute('href', $href);
    }
}
