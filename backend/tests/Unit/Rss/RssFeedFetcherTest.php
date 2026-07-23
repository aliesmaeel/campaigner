<?php

namespace Tests\Unit\Rss;

use App\Services\Rss\RssFeedException;
use App\Services\Rss\RssFeedFetcher;
use PHPUnit\Framework\TestCase;

class RssFeedFetcherTest extends TestCase
{
    public function test_parses_rss_20_newest_first(): void
    {
        $xml = <<<'XML'
<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <title>Blog</title>
    <item>
      <title>Older post</title>
      <link>https://example.com/older</link>
      <guid>older</guid>
      <description>Old excerpt</description>
      <pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Newer post</title>
      <link>https://example.com/newer</link>
      <guid>newer</guid>
      <description>New excerpt</description>
      <pubDate>Wed, 01 Jan 2025 10:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>
XML;

        $items = (new RssFeedFetcher)->parse($xml);

        $this->assertCount(2, $items);
        $this->assertSame('newer', $items[0]->guid);
        $this->assertSame('Newer post', $items[0]->title);
        $this->assertSame('https://example.com/newer', $items[0]->link);
        $this->assertSame('New excerpt', $items[0]->excerpt);
    }

    public function test_parses_atom_feed(): void
    {
        $xml = <<<'XML'
<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Blog</title>
  <entry>
    <id>urn:post:1</id>
    <title>Atom Post</title>
    <link href="https://example.com/atom-post" rel="alternate"/>
    <summary>Atom summary text</summary>
    <published>2025-06-01T12:00:00Z</published>
  </entry>
</feed>
XML;

        $items = (new RssFeedFetcher)->parse($xml);

        $this->assertCount(1, $items);
        $this->assertSame('urn:post:1', $items[0]->guid);
        $this->assertSame('Atom Post', $items[0]->title);
        $this->assertSame('https://example.com/atom-post', $items[0]->link);
        $this->assertSame('Atom summary text', $items[0]->excerpt);
    }

    public function test_rejects_invalid_xml(): void
    {
        $this->expectException(RssFeedException::class);
        (new RssFeedFetcher)->parse('<html>not a feed</html>');
    }
}
