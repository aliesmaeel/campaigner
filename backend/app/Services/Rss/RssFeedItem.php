<?php

namespace App\Services\Rss;

final class RssFeedItem
{
    public function __construct(
        public readonly string $guid,
        public readonly string $title,
        public readonly string $link,
        public readonly string $excerpt,
        public readonly ?\DateTimeInterface $publishedAt = null,
    ) {}
}
