<?php

namespace App\Services\Rss;

use App\Models\Newsletter;

class NewsletterRssService
{
    private const SEEN_GUID_LIMIT = 200;

    public function __construct(
        private readonly RssFeedFetcher $fetcher,
        private readonly RssDigestBuilder $digestBuilder,
    ) {}

    public function isRss(Newsletter $newsletter): bool
    {
        return ($newsletter->content_source ?? 'manual') === 'rss';
    }

    public function hasFeedConfigured(Newsletter $newsletter): bool
    {
        return $this->isRss($newsletter) && filled($newsletter->rss_feed_url);
    }

    /**
     * Fetch unseen items and build digest HTML, or null when there is nothing new.
     *
     * @return array{html: string, guids: list<string>, items: list<RssFeedItem>}|null
     */
    public function prepareDigest(Newsletter $newsletter): ?array
    {
        if (! $this->hasFeedConfigured($newsletter)) {
            throw new RssFeedException('RSS feed URL is not configured for this newsletter.');
        }

        $fieldMap = is_array($newsletter->rss_field_map) ? $newsletter->rss_field_map : null;
        $items = $this->fetcher->fetch((string) $newsletter->rss_feed_url, $fieldMap);
        $unseen = $this->filterUnseen($newsletter, $items);

        $max = max(1, min(10, (int) ($newsletter->rss_max_items ?: 10)));
        $selected = array_slice($unseen, 0, $max);

        if ($selected === []) {
            return null;
        }

        $guids = array_map(fn (RssFeedItem $item) => $item->guid, $selected);

        return [
            'html'  => $this->digestBuilder->build($newsletter, $selected),
            'guids' => $guids,
            'items' => $selected,
        ];
    }

    /**
     * Preview feed items and detect available element names.
     *
     * @param  array{title?: string, link?: string, guid?: string, excerpt?: string, published_at?: string}|null  $fieldMap
     * @return array{items: list<array{guid: string, title: string, link: string, excerpt: string, published_at: ?string}>, available_fields: list<string>}
     */
    public function previewFeed(string $url, int $max = 10, ?array $fieldMap = null): array
    {
        $max = max(1, min(10, $max));
        $inspected = $this->fetcher->inspect($url, $fieldMap);
        $items = array_slice($inspected['items'], 0, $max);

        return [
            'items' => array_map(fn (RssFeedItem $item) => [
                'guid'         => $item->guid,
                'title'        => $item->title,
                'link'         => $item->link,
                'excerpt'      => $item->excerpt,
                'published_at' => $item->publishedAt?->format(\DateTimeInterface::ATOM),
            ], $items),
            'available_fields' => $inspected['available_fields'],
        ];
    }

    /**
     * @param  list<string>  $guids
     */
    public function markSeen(Newsletter $newsletter, array $guids): void
    {
        $seen = array_values(array_unique(array_filter(array_merge(
            is_array($newsletter->rss_seen_guids) ? $newsletter->rss_seen_guids : [],
            $guids,
        ), fn ($g) => is_string($g) && $g !== '')));

        if (count($seen) > self::SEEN_GUID_LIMIT) {
            $seen = array_slice($seen, -self::SEEN_GUID_LIMIT);
        }

        $newsletter->update(['rss_seen_guids' => $seen]);
    }

    /**
     * @param  list<RssFeedItem>  $items
     * @return list<RssFeedItem>
     */
    private function filterUnseen(Newsletter $newsletter, array $items): array
    {
        $seen = [];
        foreach (is_array($newsletter->rss_seen_guids) ? $newsletter->rss_seen_guids : [] as $guid) {
            if (is_string($guid) && $guid !== '') {
                $seen[$guid] = true;
            }
        }

        return array_values(array_filter(
            $items,
            fn (RssFeedItem $item) => ! isset($seen[$item->guid]),
        ));
    }
}
