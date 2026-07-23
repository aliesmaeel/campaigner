<?php

namespace Tests\Unit\Rss;

use App\Models\Newsletter;
use App\Services\Rss\RssDigestBuilder;
use App\Services\Rss\RssFeedItem;
use PHPUnit\Framework\TestCase;

class RssDigestBuilderTest extends TestCase
{
    public function test_builds_digest_with_posts_and_default_intro(): void
    {
        $newsletter = new Newsletter(['subject' => 'Weekly digest', 'content_html' => null]);
        $html = (new RssDigestBuilder)->build($newsletter, [
            new RssFeedItem('g1', 'First', 'https://example.com/1', 'Excerpt one'),
            new RssFeedItem('g2', 'Second', 'https://example.com/2', 'Excerpt two'),
        ]);

        $this->assertStringContainsString("Here's what's new", $html);
        $this->assertStringContainsString('First', $html);
        $this->assertStringContainsString('https://example.com/1', $html);
        $this->assertStringContainsString('Excerpt two', $html);
        $this->assertStringContainsString('Read more', $html);
    }

    public function test_uses_custom_intro_html(): void
    {
        $newsletter = new Newsletter(['content_html' => '<p>Custom intro</p>']);
        $html = (new RssDigestBuilder)->build($newsletter, [
            new RssFeedItem('g1', 'Only', 'https://example.com/x', 'Body'),
        ]);

        $this->assertStringContainsString('Custom intro', $html);
        $this->assertStringNotContainsString("Here's what's new", $html);
    }
}
