<?php

namespace Tests\Unit\Rss;

use App\Services\Rss\RssFeedFetcher;
use PHPUnit\Framework\TestCase;

class RssFieldMapTest extends TestCase
{
    public function test_maps_custom_title_element(): void
    {
        $xml = <<<'XML'
<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <item>
      <title_en>English title</title_en>
      <link>https://example.com/a</link>
      <guid>g1</guid>
      <description>Teaser</description>
      <pubDate>Thu, 23 Jul 2026 09:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>
XML;

        $withoutMap = (new RssFeedFetcher)->parse($xml);
        $this->assertSame('Untitled', $withoutMap[0]->title);

        $withMap = (new RssFeedFetcher)->parse($xml, ['title' => 'title_en']);
        $this->assertSame('English title', $withMap[0]->title);
        $this->assertSame('https://example.com/a', $withMap[0]->link);
        $this->assertSame('Teaser', $withMap[0]->excerpt);
    }

    public function test_default_map_still_parses_standard_rss(): void
    {
        $xml = file_get_contents(dirname(__DIR__, 3).'/public/sample-rss.xml');
        $this->assertNotFalse($xml);

        $items = (new RssFeedFetcher)->parse($xml);
        $this->assertGreaterThanOrEqual(1, count($items));
        $this->assertSame('How we cut email costs with SES', $items[0]->title);
        $this->assertNotSame('', $items[0]->link);
    }

    public function test_detect_item_fields_includes_custom_tags(): void
    {
        $xml = <<<'XML'
<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <item>
      <title_en>A</title_en>
      <summary_en>B</summary_en>
      <link>https://example.com/a</link>
      <guid>g1</guid>
    </item>
  </channel>
</rss>
XML;

        $fields = (new RssFeedFetcher)->detectItemFields($xml);
        $this->assertContains('title_en', $fields);
        $this->assertContains('summary_en', $fields);
        $this->assertContains('link', $fields);
        $this->assertContains('guid', $fields);
    }

    public function test_maps_excerpt_and_guid(): void
    {
        $xml = <<<'XML'
<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Std</title>
      <url>https://example.com/custom</url>
      <id>custom-id-9</id>
      <summary_en>Custom excerpt text</summary_en>
    </item>
  </channel>
</rss>
XML;

        $items = (new RssFeedFetcher)->parse($xml, [
            'link' => 'url',
            'guid' => 'id',
            'excerpt' => 'summary_en',
        ]);

        $this->assertSame('custom-id-9', $items[0]->guid);
        $this->assertSame('https://example.com/custom', $items[0]->link);
        $this->assertSame('Custom excerpt text', $items[0]->excerpt);
    }
}
