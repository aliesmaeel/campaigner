<?php

namespace App\Services\Rss;

use App\Models\Newsletter;

class RssDigestBuilder
{
    /**
     * @param  list<RssFeedItem>  $items
     */
    public function build(Newsletter $newsletter, array $items): string
    {
        $intro = trim((string) ($newsletter->content_html ?? ''));
        if ($intro === '') {
            $intro = '<p style="margin:0 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#333;">'
                .'Here\'s what\'s new:</p>';
        }

        $blocks = [];
        foreach ($items as $item) {
            $title = e($item->title);
            $excerpt = e($item->excerpt);
            $link = e($item->link);

            $readMore = $item->link !== ''
                ? '<p style="margin:12px 0 0;"><a href="'.$link.'" style="color:#1a56db;text-decoration:underline;">Read more</a></p>'
                : '';

            $blocks[] = '<tr><td style="padding:0 0 28px;">'
                .'<h2 style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:1.3;color:#111;">'
                .($item->link !== '' ? '<a href="'.$link.'" style="color:#111;text-decoration:none;">'.$title.'</a>' : $title)
                .'</h2>'
                .($excerpt !== '' ? '<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#444;">'.$excerpt.'</p>' : '')
                .$readMore
                .'</td></tr>';
        }

        return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#ffffff;">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">'
            .'<tr><td align="center" style="padding:24px 16px;">'
            .'<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;text-align:left;">'
            .'<tr><td style="padding:0 0 8px;">'.$intro.'</td></tr>'
            .implode('', $blocks)
            .'</table></td></tr></table></body></html>';
    }
}
