<?php

namespace App\Services;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\PurchaseEvent;
use App\Support\ReportPeriod;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class CampaignEngagementService
{
    public function engagement(Sendable $blast, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $summary = $this->summary($blast, $period);

        $payload = [
            'summary' => $summary,
            'links'   => $this->linkPerformance($blast, (int) $summary['delivered'], (int) $summary['recipients'], $period),
            'period'  => $period->toArray(),
        ];

        if ($blast instanceof Campaign) {
            $payload['theme_name'] = $blast->design_theme_name;
            if ($blast->ab_enabled) {
                $payload['ab'] = $this->abResults($blast, $period);
            }
        }

        return $payload;
    }

    /**
     * Aggregate engagement across multiple campaigns that share the same design.
     *
     * @param  Collection<int, Campaign>  $campaigns
     * @return array{summary: array, links: list<array>, campaigns: list<array{id: int, name: string, sent_at: ?string}>}
     */
    public function engagementForCampaigns(Collection $campaigns, ?ReportPeriod $period = null, bool $requireSameDesign = true): array
    {
        $campaigns = $campaigns->values();
        if ($requireSameDesign) {
            $this->assertMergeable($campaigns);
        } else {
            $this->assertPeriodCampaigns($campaigns);
        }
        $period = $period ?? ReportPeriod::unbounded();

        $summary = $this->summaryForCampaigns($campaigns, $period);

        $themeNames = $campaigns->pluck('design_theme_name')->filter()->unique()->values();
        $fingerprints = $campaigns->pluck('content_fingerprint')->filter()->unique()->values();
        /** @var Campaign $first */
        $first = $campaigns->first();
        $contentHtml = $fingerprints->count() === 1 ? ($first->content_html ?? '') : '';

        return [
            'summary'   => $summary,
            'links'     => $this->buildLinkPerformance(
                'campaign',
                $campaigns->pluck('id')->all(),
                $contentHtml,
                (int) $summary['delivered'],
                (int) $summary['recipients'],
                $period,
            ),
            'theme_name' => $themeNames->count() === 1 ? $themeNames->first() : null,
            'campaigns' => $campaigns->map(static fn (Campaign $c) => [
                'id'      => $c->id,
                'name'    => $c->name,
                'sent_at' => $c->sent_at?->toIso8601String(),
            ])->all(),
            'period' => $period->toArray(),
        ];
    }

    /**
     * Combined report for campaigns sent in a date window (any design).
     *
     * @param  Collection<int, Campaign>  $campaigns
     */
    public function engagementForPeriod(Collection $campaigns, ReportPeriod $window): array
    {
        if ($campaigns->isEmpty()) {
            return [
                'summary' => $this->emptySummary(),
                'links' => [],
                'theme_name' => null,
                'campaigns' => [],
                'period' => $window->toArray(),
            ];
        }

        $payload = $this->engagementForCampaigns($campaigns, ReportPeriod::unbounded(), requireSameDesign: false);
        $payload['period'] = $window->toArray();

        return $payload;
    }

    /**
     * @param  Collection<int, Campaign>  $campaigns
     */
    public function assertMergeable(Collection $campaigns): void
    {
        if ($campaigns->count() < 2) {
            throw new InvalidArgumentException('Select at least two campaigns to merge.');
        }

        $workspaceIds = $campaigns->pluck('workspace_id')->unique();
        if ($workspaceIds->count() !== 1) {
            throw new InvalidArgumentException('All campaigns must belong to the same workspace.');
        }

        foreach ($campaigns as $campaign) {
            $sent = $campaign->status === 'sent'
                || ((int) $campaign->sent_count > 0 && $campaign->status === 'sending');
            if (! $sent) {
                throw new InvalidArgumentException('Only sent campaigns can be merged.');
            }
            if ($campaign->is_test) {
                throw new InvalidArgumentException('Test emails cannot be merged.');
            }
        }

        $fingerprints = $campaigns->pluck('content_fingerprint')->unique()->values();
        if ($fingerprints->contains(null) || $fingerprints->contains('')) {
            throw new InvalidArgumentException('Campaigns without email content cannot be merged.');
        }
        if ($fingerprints->count() !== 1) {
            throw new InvalidArgumentException('Only campaigns with the same email design can be merged.');
        }
    }

    /**
     * @param  Collection<int, Campaign>  $campaigns
     */
    public function assertPeriodCampaigns(Collection $campaigns): void
    {
        if ($campaigns->isEmpty()) {
            return;
        }

        $workspaceIds = $campaigns->pluck('workspace_id')->unique();
        if ($workspaceIds->count() !== 1) {
            throw new InvalidArgumentException('All campaigns must belong to the same workspace.');
        }

        foreach ($campaigns as $campaign) {
            $sent = $campaign->status === 'sent'
                || ((int) $campaign->sent_count > 0 && $campaign->status === 'sending');
            if (! $sent) {
                throw new InvalidArgumentException('Only sent campaigns can be included in a date-range report.');
            }
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function emptySummary(): array
    {
        return [
            'recipients' => 0,
            'sent' => 0,
            'delivered' => 0,
            'failed' => 0,
            'bounced' => 0,
            'complained' => 0,
            'opens' => 0,
            'unique_opens' => 0,
            'clicks' => 0,
            'unique_clicks' => 0,
            'unsubscribes' => 0,
            'spam_reports' => 0,
            'delivery_rate' => 0.0,
            'open_rate' => 0.0,
            'click_rate' => 0.0,
            'click_to_open_rate' => 0.0,
            'bounce_rate' => 0.0,
            'complaint_rate' => 0.0,
            'unsubscribe_rate' => 0.0,
            'sent_at' => null,
            'purchases' => 0,
            'revenue_cents' => null,
            'revenue_currency' => null,
            'revenue_by_currency' => [],
            'campaign_count' => 0,
        ];
    }

    public function summary(Sendable $blast, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $base  = EmailEngagementEvent::where('sendable_type', $blast->getMorphClass())->where('sendable_id', $blast->getKey());
        $sends = EmailSend::where('sendable_type', $blast->getMorphClass())->where('sendable_id', $blast->getKey());
        $period->constrainOccurredAt($base);
        $period->constrainSends($sends);

        $campaignIds = $blast instanceof Campaign && ! $blast->is_test
            ? [(int) $blast->getKey()]
            : [];

        $recipients = (int) $blast->total_recipients;
        $sent = (int) $blast->sent_count;
        if ($period->isBounded()) {
            $recipients = (clone $sends)->count();
            $sent = (clone $sends)->whereNotNull('sent_at')->count();
        }

        return $this->buildSummary(
            $sends,
            $base,
            $recipients,
            $sent,
            $blast->sent_at?->toIso8601String(),
            $campaignIds,
            $period,
        );
    }

    /**
     * @param  Collection<int, Campaign>  $campaigns
     */
    public function summaryForCampaigns(Collection $campaigns, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $ids = $campaigns->pluck('id')->all();
        $sends = EmailSend::where('sendable_type', 'campaign')->whereIn('sendable_id', $ids);
        $base  = EmailEngagementEvent::where('sendable_type', 'campaign')->whereIn('sendable_id', $ids);
        $period->constrainSends($sends);
        $period->constrainOccurredAt($base);

        $sentAts = $campaigns->pluck('sent_at')->filter()->sort();
        $sentAt = $sentAts->isEmpty() ? null : $sentAts->first()?->toIso8601String();

        $recipients = (int) $campaigns->sum('total_recipients');
        $sent = (int) $campaigns->sum('sent_count');
        if ($period->isBounded()) {
            $recipients = (clone $sends)->count();
            $sent = (clone $sends)->whereNotNull('sent_at')->count();
        }

        $summary = $this->buildSummary(
            $sends,
            $base,
            $recipients,
            $sent,
            $sentAt,
            array_map('intval', $ids),
            $period,
        );

        $summary['campaign_count'] = $campaigns->count();
        $summary['sent_at_latest'] = $sentAts->isEmpty()
            ? null
            : $sentAts->last()?->toIso8601String();

        return $summary;
    }

    /**
     * @param  list<int>  $campaignIds
     */
    private function buildSummary($sends, $base, int $recipients, int $sent, ?string $sentAt, array $campaignIds = [], ?ReportPeriod $period = null): array
    {
        $bounced    = (clone $sends)->where('status', 'bounced')->count();
        $complained = (clone $sends)->where('status', 'complained')->count();
        $failed     = (clone $sends)->where('status', 'failed')->count();
        $delivered  = (clone $sends)->where('status', 'sent')->count();
        $attempted  = $bounced + $complained + $failed + $delivered;

        $opens        = (clone $base)->where('event_type', 'open')->count();
        $uniqueOpens  = (clone $base)->where('event_type', 'open')->distinct('email')->count('email');
        $clicks       = (clone $base)->where('event_type', 'click')->count();
        $uniqueClicks = (clone $base)->where('event_type', 'click')->distinct('email')->count('email');
        $unsubscribes = (clone $base)->where('event_type', 'unsubscribe')->count();
        $spamReports  = (clone $base)->where('event_type', 'spam_report')->count();

        $rate = static fn (int|float $num, int|float $den): float => $den > 0
            ? round(100 * $num / $den, 2)
            : 0.0;

        $revenue = $this->revenueSummary($campaignIds, $period);

        return [
            'recipients'         => $recipients,
            'sent'               => $sent,
            'delivered'          => $delivered,
            'failed'             => $failed,
            'bounced'            => $bounced,
            'complained'         => $complained,
            'opens'              => $opens,
            'unique_opens'       => $uniqueOpens,
            'clicks'             => $clicks,
            'unique_clicks'      => $uniqueClicks,
            'unsubscribes'       => $unsubscribes,
            'spam_reports'       => $spamReports,
            'delivery_rate'      => $rate($delivered, $attempted),
            'open_rate'          => $rate($uniqueOpens, $delivered),
            'click_rate'         => $rate($uniqueClicks, $delivered),
            'click_to_open_rate' => $rate($uniqueClicks, $uniqueOpens),
            'bounce_rate'        => $rate($bounced, $attempted),
            'complaint_rate'     => $attempted > 0 ? round(100 * $complained / $attempted, 3) : 0.0,
            'unsubscribe_rate'   => $rate($unsubscribes, $delivered),
            'sent_at'            => $sentAt,
            'purchases'          => $revenue['purchases'],
            'revenue_cents'      => $revenue['revenue_cents'],
            'revenue_currency'   => $revenue['revenue_currency'],
            'revenue_by_currency'=> $revenue['revenue_by_currency'],
        ];
    }

    /**
     * @param  list<int>  $campaignIds
     * @return array{purchases: int, revenue_cents: ?int, revenue_currency: ?string, revenue_by_currency: array<string, int>}
     */
    private function revenueSummary(array $campaignIds, ?ReportPeriod $period = null): array
    {
        if ($campaignIds === []) {
            return [
                'purchases'            => 0,
                'revenue_cents'        => null,
                'revenue_currency'     => null,
                'revenue_by_currency'  => [],
            ];
        }

        $query = PurchaseEvent::query()
            ->whereIn('attributed_campaign_id', $campaignIds);
        $period?->constrainOccurredAt($query);

        $rows = $query
            ->selectRaw('currency, COUNT(*) as purchases, SUM(amount_cents) as revenue_cents')
            ->groupBy('currency')
            ->get();

        $byCurrency = [];
        $totalPurchases = 0;
        foreach ($rows as $row) {
            $currency = strtoupper((string) $row->currency);
            $cents = (int) $row->revenue_cents;
            $byCurrency[$currency] = $cents;
            $totalPurchases += (int) $row->purchases;
        }

        ksort($byCurrency);

        $singleCurrency = count($byCurrency) === 1;
        $currency = $singleCurrency ? array_key_first($byCurrency) : null;
        $revenueCents = $singleCurrency ? (int) $byCurrency[$currency] : null;

        return [
            'purchases'            => $totalPurchases,
            'revenue_cents'        => $totalPurchases === 0 ? null : $revenueCents,
            'revenue_currency'     => $totalPurchases === 0 ? null : $currency,
            'revenue_by_currency'  => $byCurrency,
        ];
    }

    public function abResults(Campaign $campaign, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $variants = [];
        $bestVariant = null;
        $bestOpenRate = -1.0;

        foreach (['a', 'b'] as $variant) {
            $stats = $this->variantSummary($campaign, $variant, $period);
            $variants[$variant] = $stats;
            if ($stats['delivered'] > 0 && $stats['open_rate'] > $bestOpenRate) {
                $bestOpenRate = $stats['open_rate'];
                $bestVariant = $variant;
            }
        }

        $type = $campaign->ab_type === 'send_time' ? 'send_time' : 'subject';

        $payload = [
            'enabled' => true,
            'type' => $type,
            'split_percent' => (int) ($campaign->ab_split_percent ?? 50),
            'variants' => $variants,
            'winner' => $bestVariant,
        ];

        if ($type === 'send_time') {
            $payload['send_at_a'] = $this->variantFirstSentAt($campaign, 'a');
            $payload['send_at_b'] = $this->variantFirstSentAt($campaign, 'b')
                ?? $campaign->scheduled_at_b?->toIso8601String();
        } else {
            $payload['subject_a'] = $campaign->subject;
            $payload['subject_b'] = $campaign->subject_b;
        }

        return $payload;
    }

    private function variantFirstSentAt(Campaign $campaign, string $variant): ?string
    {
        $value = EmailSend::where('sendable_type', $campaign->getMorphClass())
            ->where('sendable_id', $campaign->getKey())
            ->where('ab_variant', $variant)
            ->where('status', 'sent')
            ->whereNotNull('sent_at')
            ->min('sent_at');

        return $value ? \Illuminate\Support\Carbon::parse($value)->toIso8601String() : null;
    }

    private function variantSummary(Campaign $campaign, string $variant, ?ReportPeriod $period = null): array
    {
        $period = $period ?? ReportPeriod::unbounded();
        $sends = EmailSend::where('sendable_type', $campaign->getMorphClass())
            ->where('sendable_id', $campaign->getKey())
            ->where('ab_variant', $variant);
        $period->constrainSends($sends);
        $sendIds = $sends->pluck('id');

        $delivered = EmailSend::whereIn('id', $sendIds)->where('status', 'sent')->count();
        $base = EmailEngagementEvent::where('sendable_type', $campaign->getMorphClass())
            ->where('sendable_id', $campaign->getKey())
            ->whereIn('email_send_id', $sendIds);
        $period->constrainOccurredAt($base);

        $uniqueOpens = (clone $base)->where('event_type', 'open')->distinct('email')->count('email');
        $uniqueClicks = (clone $base)->where('event_type', 'click')->distinct('email')->count('email');

        $rate = static fn (int|float $num, int|float $den): float => $den > 0
            ? round(100 * $num / $den, 2)
            : 0.0;

        return [
            'recipients' => $sendIds->count(),
            'delivered' => $delivered,
            'unique_opens' => $uniqueOpens,
            'unique_clicks' => $uniqueClicks,
            'open_rate' => $rate($uniqueOpens, $delivered),
            'click_rate' => $rate($uniqueClicks, $delivered),
        ];
    }

    /** @return list<array{link_url: string, clicks: int, unique_clicks: int, click_rate: float, click_rate_of_recipients: float, in_template: bool}> */
    public function linkPerformance(Sendable $blast, int $delivered, int $recipients, ?ReportPeriod $period = null): array
    {
        return $this->buildLinkPerformance(
            $blast->getMorphClass(),
            [$blast->getKey()],
            $blast->content_html ?? '',
            $delivered,
            $recipients,
            $period,
        );
    }

    /**
     * @param  Collection<int, Campaign>  $campaigns
     * @return list<array{link_url: string, clicks: int, unique_clicks: int, click_rate: float, click_rate_of_recipients: float, in_template: bool}>
     */
    public function linkPerformanceForCampaigns(Collection $campaigns, int $delivered, int $recipients, ?ReportPeriod $period = null): array
    {
        /** @var Campaign $first */
        $first = $campaigns->first();

        return $this->buildLinkPerformance(
            'campaign',
            $campaigns->pluck('id')->all(),
            $first->content_html ?? '',
            $delivered,
            $recipients,
            $period,
        );
    }

    /**
     * @param  list<int>  $sendableIds
     * @return list<array{link_url: string, clicks: int, unique_clicks: int, click_rate: float, click_rate_of_recipients: float, in_template: bool}>
     */
    private function buildLinkPerformance(
        string $sendableType,
        array $sendableIds,
        string $contentHtml,
        int $delivered,
        int $recipients,
        ?ReportPeriod $period = null,
    ): array {
        $rate = static fn (int $num, int $den): float => $den > 0
            ? round(100 * $num / $den, 2)
            : 0.0;

        $clickQuery = EmailEngagementEvent::query()
            ->where('sendable_type', $sendableType)
            ->whereIn('sendable_id', $sendableIds)
            ->where('event_type', 'click')
            ->whereNotNull('link_url')
            ->where('link_url', '!=', '');
        $period?->constrainOccurredAt($clickQuery);

        $clickStats = $clickQuery
            ->selectRaw('link_url, COUNT(*) as clicks, COUNT(DISTINCT email) as unique_clicks')
            ->groupBy('link_url')
            ->get();

        $statsByNorm = [];
        foreach ($clickStats as $row) {
            $statsByNorm[$this->normalizeLink($row->link_url)] = $row;
        }

        $templateLinks = $this->extractTemplateLinksFromHtml($contentHtml);
        $seen          = [];
        $rows          = [];

        $addRow = function (string $displayUrl, bool $inTemplate) use (&$rows, &$seen, $statsByNorm, $delivered, $recipients, $rate) {
            $norm = $this->normalizeLink($displayUrl);
            if ($norm === '' || isset($seen[$norm])) {
                return;
            }
            $seen[$norm] = true;

            $stat   = $statsByNorm[$norm] ?? $this->findFuzzyStat($norm, $statsByNorm);
            $unique = (int) ($stat?->unique_clicks ?? 0);
            $clicks = (int) ($stat?->clicks ?? 0);
            $url    = $stat?->link_url ?? $displayUrl;

            $rows[] = [
                'link_url'                 => $url,
                'clicks'                   => $clicks,
                'unique_clicks'            => $unique,
                'click_rate'               => $rate($unique, $delivered),
                'click_rate_of_recipients' => $rate($unique, $recipients),
                'in_template'              => $inTemplate,
            ];
        };

        foreach ($templateLinks as $url) {
            $addRow($url, true);
        }

        foreach ($clickStats as $row) {
            $addRow($row->link_url, false);
        }

        usort($rows, static fn (array $a, array $b) => $b['unique_clicks'] <=> $a['unique_clicks']
            ?: $b['clicks'] <=> $a['clicks']);

        return $rows;
    }

    /** @return list<string> */
    private function extractTemplateLinksFromHtml(string $html): array
    {
        if ($html === '') {
            return [];
        }

        if (!preg_match_all('/<a\b[^>]*\bhref=(["\'])([^"\']+)\1/i', $html, $matches)) {
            return [];
        }

        $links = [];
        foreach ($matches[2] as $href) {
            $href = trim(html_entity_decode($href, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if ($this->shouldSkipTemplateLink($href)) {
                continue;
            }
            $links[] = $href;
        }

        return array_values(array_unique($links));
    }

    private function shouldSkipTemplateLink(string $href): bool
    {
        if ($href === '' || $href === '#') {
            return true;
        }

        $lower = strtolower($href);
        if (str_starts_with($lower, 'mailto:') || str_starts_with($lower, 'tel:')) {
            return true;
        }

        if (str_contains($href, '{{unsubscribe_url}}') || str_contains($lower, '/unsubscribe/')) {
            return true;
        }

        return false;
    }

    private function normalizeLink(string $url): string
    {
        $url = trim(html_entity_decode($url, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if ($url === '') {
            return '';
        }

        if (!preg_match('~^https?://~i', $url)) {
            $url = 'https://' . ltrim($url, '/');
        }

        $parts = parse_url($url);
        if ($parts === false) {
            return strtolower($url);
        }

        $host = strtolower($parts['host'] ?? '');
        $path = $parts['path'] ?? '';
        $path = $path !== '/' ? rtrim($path, '/') : '';

        return $host . $path . (isset($parts['query']) ? '?' . $parts['query'] : '');
    }

    /** @param array<string, object> $statsByNorm */
    private function findFuzzyStat(string $norm, array $statsByNorm): ?object
    {
        foreach ($statsByNorm as $key => $stat) {
            if (str_contains($key, $norm) || str_contains($norm, $key)) {
                return $stat;
            }
        }

        return null;
    }

    /** @return list<string> */
    public function exportHeaders(string $type): array
    {
        return match ($type) {
            'opens' => ['email', 'first_name', 'last_name', 'tags', 'opens', 'first_opened_at', 'last_opened_at'],
            'clicks' => ['email', 'first_name', 'last_name', 'tags', 'clicks', 'first_clicked_at', 'last_clicked_at', 'links_clicked'],
            'unsubscribes', 'spam_reports' => ['email', 'first_name', 'last_name', 'tags', 'occurred_at'],
            'failed', 'bounced' => ['email', 'first_name', 'last_name', 'tags', 'status', 'reason', 'bounce_type', 'bounce_sub_type', 'occurred_at'],
            default => throw new \InvalidArgumentException("Unknown export type: {$type}"),
        };
    }

    public function exportFilename(Sendable $blast, string $type, ?string $linkUrl = null): string
    {
        $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower($blast->name)) ?: 'campaign';
        $base = trim($slug, '-') . "-{$type}";

        if ($linkUrl) {
            $linkSlug = preg_replace('/[^a-z0-9]+/i', '-', strtolower(parse_url($linkUrl, PHP_URL_HOST) ?: 'link')) ?: 'link';
            $base .= '-' . trim($linkSlug, '-');
        }

        return $base . '.csv';
    }

    public function streamExport(Sendable $blast, string $type, $handle, ?string $linkUrl = null, ?ReportPeriod $period = null): void
    {
        $period = $period ?? ReportPeriod::unbounded();
        fputcsv($handle, $this->exportHeaders($type));

        if (in_array($type, ['failed', 'bounced'], true)) {
            $this->streamSendStatusExport($blast, $type, $handle, $period);

            return;
        }

        $eventType = match ($type) {
            'opens'        => 'open',
            'clicks'       => 'click',
            'unsubscribes' => 'unsubscribe',
            'spam_reports' => 'spam_report',
            default        => throw new \InvalidArgumentException("Unknown export type: {$type}"),
        };

        $query = $this->exportQuery($blast, $eventType, $type, $linkUrl, $period);

        $query->orderBy('email')->chunk(500, function ($rows) use ($handle, $type, $blast) {
            $lookup = $this->contactsForRows($blast, $rows);

            foreach ($rows as $row) {
                $contact = $this->contactForRow($lookup, $row->contact_id ?? null, $row->email ?? null);
                fputcsv($handle, $this->exportRow($type, $row, $contact));
            }
        });
    }

    /**
     * Paginated recipients for a report list, including current contact tags.
     *
     * @return array{data: list<array<string, mixed>>, total: int, page: int, per_page: int}
     */
    public function recipients(Sendable $blast, string $type, int $page = 1, int $perPage = 50, ?string $linkUrl = null, ?ReportPeriod $period = null): array
    {
        if (in_array($type, ['failed', 'bounced'], true)) {
            return $this->deliveryProblems($blast, $type, $page, $perPage, $period);
        }

        $eventType = match ($type) {
            'opens' => 'open',
            'clicks' => 'click',
            'unsubscribes' => 'unsubscribe',
            'spam_reports' => 'spam_report',
            default => throw new InvalidArgumentException("Unknown recipient list type: {$type}"),
        };

        $perPage = max(1, min(200, $perPage));
        $page = max(1, $page);
        $period = $period ?? ReportPeriod::unbounded();

        $query = $this->exportQuery($blast, $eventType, $type, $linkUrl, $period);
        $total = (int) DB::query()->fromSub($query, 'recipient_rows')->count();

        $rows = $query
            ->orderBy('email')
            ->forPage($page, $perPage)
            ->get();

        $lookup = $this->contactsForRows($blast, $rows);

        $data = $rows->map(function ($row) use ($lookup, $type) {
            $contact = $this->contactForRow($lookup, $row->contact_id ?? null, $row->email ?? null);

            $payload = [
                'email' => $row->email,
                'first_name' => $contact?->first_name,
                'last_name' => $contact?->last_name,
                'tags' => $this->tagPayload($contact),
            ];

            if (in_array($type, ['opens', 'clicks'], true)) {
                $payload['count'] = (int) $row->event_count;
                $payload['first_at'] = $row->first_at;
                $payload['last_at'] = $row->last_at;
            } else {
                $payload['occurred_at'] = $row->occurred_at;
            }

            if ($type === 'clicks') {
                $payload['links'] = $row->links ?? '';
            }

            return $payload;
        })->all();

        return ['data' => $data, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    /**
     * Paginated failed/bounced recipients for in-app click-through.
     *
     * @return array{data: list<array<string, mixed>>, total: int}
     */
    public function deliveryProblems(Sendable $blast, string $type, int $page = 1, int $perPage = 50, ?ReportPeriod $period = null): array
    {
        if (! in_array($type, ['failed', 'bounced'], true)) {
            throw new InvalidArgumentException("Unknown delivery problem type: {$type}");
        }

        $status = $type === 'bounced' ? 'bounced' : 'failed';
        $perPage = max(1, min(200, $perPage));
        $page = max(1, $page);
        $period = $period ?? ReportPeriod::unbounded();

        $base = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('status', $status);
        $period->constrainSends($base);

        $total = (clone $base)->count();

        $sends = (clone $base)
            ->orderByDesc('id')
            ->forPage($page, $perPage)
            ->get();

        $lookup = $this->contactsForRows($blast, $sends);

        $rows = $sends
            ->map(function (EmailSend $row) use ($lookup) {
                $contact = $this->contactForRow($lookup, $row->contact_id, $row->email);

                return [
                    'email' => $row->email,
                    'first_name' => $contact?->first_name,
                    'last_name' => $contact?->last_name,
                    'tags' => $this->tagPayload($contact),
                    'status' => $row->status,
                    'reason' => $row->error,
                    'bounce_type' => $row->bounce_type,
                    'bounce_sub_type' => $row->bounce_sub_type,
                    'occurred_at' => ($row->sent_at ?? $row->created_at)?->toIso8601String(),
                ];
            })
            ->all();

        return ['data' => $rows, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    private function streamSendStatusExport(Sendable $blast, string $type, $handle, ?ReportPeriod $period = null): void
    {
        $status = $type === 'bounced' ? 'bounced' : 'failed';
        $period = $period ?? ReportPeriod::unbounded();

        $query = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('status', $status);
        $period->constrainSends($query);

        $query
            ->orderBy('email')
            ->chunk(500, function ($rows) use ($handle, $type, $blast) {
                $lookup = $this->contactsForRows($blast, $rows);

                foreach ($rows as $row) {
                    $contact = $this->contactForRow($lookup, $row->contact_id, $row->email);
                    fputcsv($handle, $this->exportRow($type, (object) [
                        'email' => $row->email,
                        'contact_id' => $row->contact_id,
                        'status' => $row->status,
                        'error' => $row->error,
                        'bounce_type' => $row->bounce_type,
                        'bounce_sub_type' => $row->bounce_sub_type,
                        'occurred_at' => ($row->sent_at ?? $row->created_at)?->toDateTimeString(),
                    ], $contact));
                }
            });
    }

    private function exportQuery(Sendable $blast, string $eventType, string $exportType, ?string $linkUrl = null, ?ReportPeriod $period = null): Builder
    {
        $base = DB::table('email_engagement_events')
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('event_type', $eventType);
        $period?->constrainOccurredAt($base);

        if ($linkUrl && $exportType === 'clicks') {
            $norm = $this->normalizeLink($linkUrl);
            $base->where(function ($q) use ($linkUrl, $norm) {
                $q->where('link_url', $linkUrl)
                    ->orWhere('link_url', 'like', '%' . $norm . '%');
            });
        }

        if (in_array($exportType, ['opens', 'clicks'], true)) {
            $select = [
                'email',
                DB::raw('MAX(contact_id) as contact_id'),
                DB::raw('COUNT(*) as event_count'),
                DB::raw('MIN(occurred_at) as first_at'),
                DB::raw('MAX(occurred_at) as last_at'),
            ];

            if ($exportType === 'clicks') {
                $select[] = DB::raw('GROUP_CONCAT(DISTINCT link_url ORDER BY link_url SEPARATOR " | ") as links');
            }

            return $base
                ->select($select)
                ->groupBy('email');
        }

        return $base
            ->select([
                'email',
                DB::raw('MAX(contact_id) as contact_id'),
                DB::raw('MAX(occurred_at) as occurred_at'),
            ])
            ->groupBy('email');
    }

    private function exportRow(string $type, object $row, ?Contact $contact): array
    {
        $email      = $row->email;
        $firstName  = $contact?->first_name ?? '';
        $lastName   = $contact?->last_name ?? '';
        $tags       = $this->tagCsv($contact);

        return match ($type) {
            'opens' => [
                $email,
                $firstName,
                $lastName,
                $tags,
                (int) $row->event_count,
                $row->first_at,
                $row->last_at,
            ],
            'clicks' => [
                $email,
                $firstName,
                $lastName,
                $tags,
                (int) $row->event_count,
                $row->first_at,
                $row->last_at,
                $row->links ?? '',
            ],
            'unsubscribes', 'spam_reports' => [
                $email,
                $firstName,
                $lastName,
                $tags,
                $row->occurred_at,
            ],
            'failed', 'bounced' => [
                $email,
                $firstName,
                $lastName,
                $tags,
                $row->status ?? $type,
                $row->error ?? '',
                $row->bounce_type ?? '',
                $row->bounce_sub_type ?? '',
                $row->occurred_at ?? '',
            ],
            default => [],
        };
    }

    /**
     * @param  Collection<int, object>  $rows
     * @return array{by_id: Collection<int, Contact>, by_email: Collection<string, Contact>}
     */
    private function contactsForRows(Sendable $blast, Collection $rows): array
    {
        $contactIds = $rows->pluck('contact_id')->filter()->unique()->values();
        $emails = $rows->pluck('email')
            ->filter()
            ->flatMap(function ($email) {
                $raw = trim((string) $email);

                return [$raw, strtolower($raw)];
            })
            ->unique()
            ->values();

        if ($contactIds->isEmpty() && $emails->isEmpty()) {
            return ['by_id' => collect(), 'by_email' => collect()];
        }

        $contacts = Contact::query()
            ->with(['tags:id,name,color'])
            ->where('workspace_id', $blast->workspace_id)
            ->where(function ($query) use ($contactIds, $emails) {
                if ($contactIds->isNotEmpty()) {
                    $query->whereIn('id', $contactIds);
                }
                if ($emails->isNotEmpty()) {
                    $method = $contactIds->isNotEmpty() ? 'orWhereIn' : 'whereIn';
                    $query->{$method}('email', $emails);
                }
            })
            ->get();

        return [
            'by_id' => $contacts->keyBy('id'),
            'by_email' => $contacts->keyBy(fn (Contact $contact) => strtolower((string) $contact->email)),
        ];
    }

    /**
     * @param  array{by_id: Collection<int, Contact>, by_email: Collection<string, Contact>}  $lookup
     */
    private function contactForRow(array $lookup, mixed $contactId, mixed $email): ?Contact
    {
        if ($contactId && $lookup['by_id']->has((int) $contactId)) {
            return $lookup['by_id']->get((int) $contactId);
        }

        $normalized = strtolower(trim((string) $email));

        return $normalized !== '' ? $lookup['by_email']->get($normalized) : null;
    }

    /** @return list<array{id: int, name: string, color: string}> */
    private function tagPayload(?Contact $contact): array
    {
        if (! $contact) {
            return [];
        }

        return $contact->tags
            ->sortBy('name', SORT_NATURAL | SORT_FLAG_CASE)
            ->values()
            ->map(fn ($tag) => [
                'id' => (int) $tag->id,
                'name' => (string) $tag->name,
                'color' => (string) ($tag->color ?: '#6366f1'),
            ])
            ->all();
    }

    private function tagCsv(?Contact $contact): string
    {
        return collect($this->tagPayload($contact))->pluck('name')->implode(', ');
    }
}
