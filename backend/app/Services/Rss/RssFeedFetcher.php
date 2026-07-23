<?php

namespace App\Services\Rss;

use Illuminate\Support\Facades\Http;
use SimpleXMLElement;

class RssFeedFetcher
{
    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}|null  $fieldMap
     * @return list<RssFeedItem>
     */
    public function fetch(string $url, ?array $fieldMap = null): array
    {
        return $this->parse($this->loadBody($url), $fieldMap);
    }

    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}|null  $fieldMap
     * @return array{items: list<RssFeedItem>, available_fields: list<string>}
     */
    public function inspect(string $url, ?array $fieldMap = null): array
    {
        $body = $this->loadBody($url);

        return [
            'items'            => $this->parse($body, $fieldMap),
            'available_fields' => $this->detectItemFields($body),
        ];
    }

    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}|null  $fieldMap
     * @return list<RssFeedItem>
     */
    public function parse(string $xml, ?array $fieldMap = null): array
    {
        $root = $this->loadXml($xml);
        $map = $this->normalizeMap($fieldMap);
        $rootName = strtolower($root->getName());

        if ($rootName === 'rss' || isset($root->channel)) {
            return $this->parseRss($root, $map);
        }

        if ($rootName === 'feed') {
            return $this->parseAtom($root, $map);
        }

        throw new RssFeedException('Unsupported feed format. Expected RSS 2.0 or Atom.');
    }

    /**
     * @return list<string>
     */
    public function detectItemFields(string $xml): array
    {
        $root = $this->loadXml($xml);
        $rootName = strtolower($root->getName());
        $names = [];

        if ($rootName === 'rss' || isset($root->channel)) {
            $channel = $root->channel ?? $root;
            foreach ($channel->item ?? [] as $item) {
                $this->collectChildNames($item, $names);
            }
        } elseif ($rootName === 'feed') {
            foreach ($root->entry ?? [] as $entry) {
                $this->collectChildNames($entry, $names);
            }
        } else {
            throw new RssFeedException('Unsupported feed format. Expected RSS 2.0 or Atom.');
        }

        $list = array_keys($names);
        sort($list, SORT_STRING | SORT_FLAG_CASE);

        return $list;
    }

    private function loadBody(string $url): string
    {
        $url = trim($url);
        if ($url === '' || ! filter_var($url, FILTER_VALIDATE_URL)) {
            throw new RssFeedException('Invalid RSS feed URL.');
        }

        $localBody = $this->readLocalPublicFile($url);
        if ($localBody !== null) {
            return $localBody;
        }

        try {
            $response = Http::timeout(15)
                ->withHeaders(['Accept' => 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'])
                ->get($url);
        } catch (\Throwable $e) {
            throw new RssFeedException('Could not fetch the RSS feed: '.$e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            throw new RssFeedException('RSS feed returned HTTP '.$response->status().'.');
        }

        $body = trim((string) $response->body());
        if ($body === '') {
            throw new RssFeedException('RSS feed response was empty.');
        }

        return $body;
    }

    private function loadXml(string $xml): SimpleXMLElement
    {
        $previous = libxml_use_internal_errors(true);
        try {
            $root = simplexml_load_string($xml, SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }

        if ($root === false) {
            throw new RssFeedException('Response is not valid RSS or Atom XML.');
        }

        return $root;
    }

    /**
     * If $url points at a file under this app's public/ directory, read it from disk.
     */
    private function readLocalPublicFile(string $url): ?string
    {
        $parts = parse_url($url);
        if (! is_array($parts) || empty($parts['host']) || empty($parts['path'])) {
            return null;
        }

        $host = strtolower($parts['host']);
        $isLoopback = in_array($host, ['localhost', '127.0.0.1', '::1'], true);

        $appHost = parse_url((string) config('app.url'), PHP_URL_HOST);
        $matchesApp = is_string($appHost) && strcasecmp($host, $appHost) === 0;

        if (! $isLoopback && ! $matchesApp) {
            return null;
        }

        $relative = ltrim(rawurldecode($parts['path']), '/');
        if ($relative === '' || str_contains($relative, '..')) {
            return null;
        }

        $publicRoot = realpath(public_path());
        if ($publicRoot === false) {
            return null;
        }

        $fullPath = realpath($publicRoot.DIRECTORY_SEPARATOR.str_replace('/', DIRECTORY_SEPARATOR, $relative));
        if ($fullPath === false || ! str_starts_with($fullPath, $publicRoot.DIRECTORY_SEPARATOR)) {
            return null;
        }

        if (! is_file($fullPath) || ! is_readable($fullPath)) {
            return null;
        }

        $body = file_get_contents($fullPath);
        if ($body === false) {
            throw new RssFeedException('Could not read local RSS feed file.');
        }

        $body = trim($body);
        if ($body === '') {
            throw new RssFeedException('RSS feed response was empty.');
        }

        return $body;
    }

    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}  $map
     * @return list<RssFeedItem>
     */
    private function parseRss(SimpleXMLElement $root, array $map): array
    {
        $channel = $root->channel ?? $root;
        $items = [];

        foreach ($channel->item ?? [] as $item) {
            $title = $this->childText($item, $map['title'] ?? null) ?: $this->text($item->title);
            $link = $this->resolveLink($item, $map['link'] ?? null, isAtom: false);
            $guid = $this->childText($item, $map['guid'] ?? null) ?: $this->text($item->guid) ?: $link;
            if ($guid === '' && $title === '') {
                continue;
            }
            if ($guid === '') {
                $guid = md5($title.'|'.$link);
            }

            $excerptSource = $this->childText($item, $map['excerpt'] ?? null);
            if ($excerptSource === '') {
                $excerptSource = $this->rssDescription($item);
            }

            $published = $this->childText($item, $map['published_at'] ?? null) ?: $this->text($item->pubDate);

            $items[] = new RssFeedItem(
                guid: $guid,
                title: $title !== '' ? $title : 'Untitled',
                link: $link,
                excerpt: $this->excerpt($excerptSource),
                publishedAt: $this->parseDate($published),
            );
        }

        return $this->sortNewestFirst($items);
    }

    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}  $map
     * @return list<RssFeedItem>
     */
    private function parseAtom(SimpleXMLElement $root, array $map): array
    {
        $items = [];

        foreach ($root->entry ?? [] as $entry) {
            $title = $this->childText($entry, $map['title'] ?? null) ?: $this->text($entry->title);
            $link = $this->resolveLink($entry, $map['link'] ?? null, isAtom: true);
            $guid = $this->childText($entry, $map['guid'] ?? null) ?: $this->text($entry->id) ?: $link;
            if ($guid === '' && $title === '') {
                continue;
            }
            if ($guid === '') {
                $guid = md5($title.'|'.$link);
            }

            $excerptSource = $this->childText($entry, $map['excerpt'] ?? null);
            if ($excerptSource === '') {
                $excerptSource = $this->text($entry->summary);
                if ($excerptSource === '') {
                    $excerptSource = $this->text($entry->content);
                }
            }

            $published = $this->childText($entry, $map['published_at'] ?? null)
                ?: $this->text($entry->published)
                ?: $this->text($entry->updated);

            $items[] = new RssFeedItem(
                guid: $guid,
                title: $title !== '' ? $title : 'Untitled',
                link: $link,
                excerpt: $this->excerpt($excerptSource),
                publishedAt: $this->parseDate($published),
            );
        }

        return $this->sortNewestFirst($items);
    }

    private function resolveLink(SimpleXMLElement $node, ?string $mappedName, bool $isAtom): string
    {
        $name = $mappedName !== null && $mappedName !== '' ? $mappedName : 'link';

        if (strcasecmp($name, 'link') === 0) {
            if ($isAtom) {
                return $this->atomLink($node);
            }

            return $this->text($node->link);
        }

        $custom = $this->childText($node, $name);
        if ($custom !== '') {
            return $custom;
        }

        // Prefer href attribute on a custom-named element if present.
        $el = $this->findChild($node, $name);
        if ($el !== null) {
            $href = (string) ($el->attributes()['href'] ?? '');
            if ($href !== '') {
                return $href;
            }
        }

        return $isAtom ? $this->atomLink($node) : $this->text($node->link);
    }

    private function childText(SimpleXMLElement $parent, ?string $localName): string
    {
        if ($localName === null || $localName === '') {
            return '';
        }

        $child = $this->findChild($parent, $localName);

        return $child !== null ? $this->text($child) : '';
    }

    private function findChild(SimpleXMLElement $parent, string $localName): ?SimpleXMLElement
    {
        $target = strtolower($localName);

        foreach ($parent->children() as $child) {
            if (strtolower($child->getName()) === $target) {
                return $child;
            }
        }

        foreach ($parent->getNamespaces(true) as $ns) {
            foreach ($parent->children($ns) as $child) {
                if (strtolower($child->getName()) === $target) {
                    return $child;
                }
            }
        }

        return null;
    }

    /**
     * @param  array<string, true>  $names
     */
    private function collectChildNames(SimpleXMLElement $item, array &$names): void
    {
        foreach ($item->children() as $child) {
            $name = $child->getName();
            if ($name !== '') {
                $names[$name] = true;
            }
        }

        foreach ($item->getNamespaces(true) as $ns) {
            foreach ($item->children($ns) as $child) {
                $name = $child->getName();
                if ($name !== '') {
                    $names[$name] = true;
                }
            }
        }
    }

    /**
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}|null  $fieldMap
     * @return array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}
     */
    private function normalizeMap(?array $fieldMap): array
    {
        if (! is_array($fieldMap)) {
            return [];
        }

        $out = [];
        foreach (['title', 'link', 'guid', 'excerpt', 'published_at'] as $key) {
            $value = $fieldMap[$key] ?? null;
            if (is_string($value) && trim($value) !== '') {
                $out[$key] = trim($value);
            }
        }

        return $out;
    }

    private function rssDescription(SimpleXMLElement $item): string
    {
        $description = $this->text($item->description);
        if ($description !== '') {
            return $description;
        }

        $contentNs = $item->children('http://purl.org/rss/1.0/modules/content/');
        if (isset($contentNs->encoded)) {
            return $this->text($contentNs->encoded);
        }

        return '';
    }

    private function atomLink(SimpleXMLElement $entry): string
    {
        foreach ($entry->link ?? [] as $link) {
            $attrs = $link->attributes();
            $rel = strtolower((string) ($attrs['rel'] ?? 'alternate'));
            $href = (string) ($attrs['href'] ?? '');
            if ($href !== '' && ($rel === 'alternate' || $rel === '')) {
                return $href;
            }
        }

        foreach ($entry->link ?? [] as $link) {
            $href = (string) ($link->attributes()['href'] ?? '');
            if ($href !== '') {
                return $href;
            }
        }

        return '';
    }

    private function text(mixed $node): string
    {
        if ($node === null) {
            return '';
        }

        return trim(html_entity_decode(strip_tags((string) $node), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }

    private function excerpt(string $text, int $max = 280): string
    {
        $text = preg_replace('/\s+/u', ' ', trim($text)) ?? '';
        if (mb_strlen($text) <= $max) {
            return $text;
        }

        return rtrim(mb_substr($text, 0, $max - 1)).'…';
    }

    private function parseDate(string $value): ?\DateTimeInterface
    {
        if ($value === '') {
            return null;
        }

        try {
            return new \DateTimeImmutable($value);
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @param  list<RssFeedItem>  $items
     * @return list<RssFeedItem>
     */
    private function sortNewestFirst(array $items): array
    {
        usort($items, function (RssFeedItem $a, RssFeedItem $b) {
            $aTs = $a->publishedAt?->getTimestamp() ?? 0;
            $bTs = $b->publishedAt?->getTimestamp() ?? 0;
            if ($aTs === $bTs) {
                return 0;
            }

            return $bTs <=> $aTs;
        });

        return array_values($items);
    }
}
