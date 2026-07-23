<?php

namespace Tests\Unit\Rss;

use App\Models\Newsletter;
use App\Services\Rss\NewsletterRssService;
use App\Services\Rss\RssDigestBuilder;
use App\Services\Rss\RssFeedFetcher;
use App\Services\Rss\RssFeedItem;
use PHPUnit\Framework\TestCase;

class NewsletterRssServiceTest extends TestCase
{
    public function test_prepare_digest_filters_seen_and_caps_items(): void
    {
        $fetcher = new class extends RssFeedFetcher
        {
            public function fetch(string $url, ?array $fieldMap = null): array
            {
                return [
                    new RssFeedItem('a', 'A', 'https://ex.com/a', 'a'),
                    new RssFeedItem('b', 'B', 'https://ex.com/b', 'b'),
                    new RssFeedItem('c', 'C', 'https://ex.com/c', 'c'),
                ];
            }
        };

        $service = new NewsletterRssService($fetcher, new RssDigestBuilder);
        $newsletter = new Newsletter([
            'content_source' => 'rss',
            'rss_feed_url' => 'https://example.com/feed.xml',
            'rss_max_items' => 2,
            'rss_seen_guids' => ['a'],
        ]);

        $result = $service->prepareDigest($newsletter);

        $this->assertNotNull($result);
        $this->assertSame(['b', 'c'], $result['guids']);
        $this->assertStringContainsString('B', $result['html']);
        $this->assertStringContainsString('C', $result['html']);
        $this->assertStringNotContainsString('>A<', $result['html']);
    }

    public function test_prepare_digest_returns_null_when_nothing_new(): void
    {
        $fetcher = new class extends RssFeedFetcher
        {
            public function fetch(string $url, ?array $fieldMap = null): array
            {
                return [
                    new RssFeedItem('a', 'A', 'https://ex.com/a', 'a'),
                ];
            }
        };

        $service = new NewsletterRssService($fetcher, new RssDigestBuilder);
        $newsletter = new Newsletter([
            'content_source' => 'rss',
            'rss_feed_url' => 'https://example.com/feed.xml',
            'rss_max_items' => 10,
            'rss_seen_guids' => ['a'],
        ]);

        $this->assertNull($service->prepareDigest($newsletter));
    }
}
