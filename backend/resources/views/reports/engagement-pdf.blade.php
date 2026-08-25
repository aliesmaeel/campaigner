<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $title }}</title>
    <style>
        @page { margin: 28px 32px; }

        body {
            font-family: DejaVu Sans, sans-serif;
            font-size: 11px;
            color: #0f172a;
            margin: 0;
            line-height: 1.45;
        }

        /* Header */
        .header {
            background: #1e3a8a;
            color: #ffffff;
            padding: 18px 20px;
            border-radius: 10px;
            margin-bottom: 18px;
        }
        .header__eyebrow {
            font-size: 9px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #93c5fd;
            margin: 0 0 4px;
        }
        .header__title {
            font-size: 18px;
            font-weight: 700;
            margin: 0 0 4px;
            color: #ffffff;
        }
        .header__meta {
            font-size: 10px;
            color: #bfdbfe;
            margin: 0;
        }

        /* Sections */
        .section {
            margin-bottom: 18px;
        }
        .section__title {
            font-size: 12px;
            font-weight: 700;
            color: #0f172a;
            margin: 0 0 10px;
            padding-bottom: 6px;
            border-bottom: 2px solid #e2e8f0;
        }
        .section__title span {
            display: inline-block;
            border-bottom: 2px solid #3b82f6;
            margin-bottom: -8px;
            padding-bottom: 6px;
        }

        /* Campaign list (merged) */
        .campaigns {
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            border-radius: 8px;
            padding: 10px 14px;
            margin-bottom: 18px;
        }
        .campaigns__title {
            font-size: 10px;
            font-weight: 700;
            color: #1d4ed8;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            margin: 0 0 6px;
        }
        .campaigns ul {
            margin: 0;
            padding-left: 16px;
        }
        .campaigns li {
            margin-bottom: 3px;
            color: #1e3a8a;
            font-size: 11px;
        }
        .muted { color: #64748b; }

        /* Funnel strip */
        .funnel {
            width: 100%;
            border-collapse: separate;
            border-spacing: 8px 0;
            margin: 0 0 18px;
        }
        .funnel td {
            width: 33.33%;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 12px 14px;
            text-align: center;
            vertical-align: top;
        }
        .funnel__rate {
            font-size: 22px;
            font-weight: 700;
            line-height: 1.1;
            margin: 0 0 4px;
        }
        .funnel__label {
            font-size: 11px;
            font-weight: 700;
            color: #334155;
            margin: 0 0 2px;
        }
        .funnel__detail {
            font-size: 9px;
            color: #64748b;
            margin: 0;
        }
        .c-green { color: #16a34a; }
        .c-blue { color: #2563eb; }
        .c-purple { color: #7c3aed; }
        .c-red { color: #dc2626; }
        .c-orange { color: #ea580c; }
        .c-rose { color: #e11d48; }

        /* Stat cards grid */
        .stat-grid {
            width: 100%;
            border-collapse: separate;
            border-spacing: 8px 8px;
            margin: 0 0 4px;
        }
        .stat-grid td {
            width: 25%;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 10px 12px;
            vertical-align: top;
        }
        .stat-card__label {
            font-size: 9px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #64748b;
            margin: 0 0 4px;
        }
        .stat-card__value {
            font-size: 16px;
            font-weight: 700;
            color: #0f172a;
            margin: 0;
            line-height: 1.2;
        }
        .stat-card__sub {
            font-size: 9px;
            color: #64748b;
            margin: 3px 0 0;
        }

        /* Colored left border accents on cards */
        .accent-green { border-left: 3px solid #22c55e; }
        .accent-blue { border-left: 3px solid #3b82f6; }
        .accent-purple { border-left: 3px solid #8b5cf6; }
        .accent-red { border-left: 3px solid #ef4444; }
        .accent-orange { border-left: 3px solid #fb923c; }
        .accent-rose { border-left: 3px solid #f87171; }
        .accent-slate { border-left: 3px solid #94a3b8; }

        /* Links table */
        table.links {
            table-layout: fixed;
            width: 100%;
            border-collapse: collapse;
            margin-top: 4px;
        }
        table.links thead th {
            background: #1e3a8a;
            color: #ffffff;
            font-size: 9px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            text-align: left;
            padding: 8px 10px;
        }
        table.links thead th:first-child { border-radius: 6px 0 0 0; }
        table.links thead th:last-child { border-radius: 0 6px 0 0; }
        table.links th:nth-child(1),
        table.links td:nth-child(1) { width: 52%; }
        table.links th:nth-child(2),
        table.links td:nth-child(2) { width: 16%; }
        table.links th:nth-child(3),
        table.links td:nth-child(3) { width: 16%; }
        table.links th:nth-child(4),
        table.links td:nth-child(4) { width: 16%; }
        table.links tbody td {
            padding: 8px 10px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
            font-size: 10px;
        }
        table.links tbody tr:nth-child(even) td {
            background: #f8fafc;
        }
        table.links td:nth-child(2),
        table.links td:nth-child(3),
        table.links td:nth-child(4) {
            white-space: nowrap;
            font-weight: 600;
        }
        .link-rate { color: #7c3aed; }
        .link-url {
            font-size: 9px;
            color: #334155;
            word-wrap: break-word;
            overflow-wrap: anywhere;
            word-break: break-all;
        }

        .footer {
            margin-top: 20px;
            padding-top: 10px;
            border-top: 1px solid #e2e8f0;
            font-size: 9px;
            color: #94a3b8;
            text-align: center;
        }
    </style>
</head>
<body>
    @php
        $s = $summary ?? [];
        $pct = static fn ($n) => number_format((float) ($n ?? 0), 2) . '%';
        $n = static fn ($v) => number_format((int) ($v ?? 0));
    @endphp

    <div class="header">
        <p class="header__eyebrow">Engagement report</p>
        <h1 class="header__title">{{ $title }}</h1>
        <p class="header__meta">
            Generated {{ $generated }}
            @if (!empty($themeName))
                · Theme: {{ $themeName }}
            @endif
            @php
                $periodFrom = is_array($period ?? null) ? ($period['from'] ?? null) : null;
                $periodTo = is_array($period ?? null) ? ($period['to'] ?? null) : null;
            @endphp
            @if ($periodFrom || $periodTo)
                · {{ $periodFrom ? \Illuminate\Support\Carbon::parse($periodFrom)->toFormattedDateString() : 'the beginning' }}
                – {{ $periodTo ? \Illuminate\Support\Carbon::parse($periodTo)->toFormattedDateString() : 'now' }}
            @endif
        </p>
    </div>

    @if (!empty($campaigns))
        <div class="campaigns">
            <p class="campaigns__title">Included campaigns ({{ count($campaigns) }})</p>
            <ul>
                @foreach ($campaigns as $campaign)
                    <li>
                        {{ $campaign['name'] }}
                        @if (!empty($campaign['sent_at']))
                            <span class="muted">— {{ \Illuminate\Support\Carbon::parse($campaign['sent_at'])->toFormattedDateString() }}</span>
                        @endif
                    </li>
                @endforeach
            </ul>
        </div>
    @endif

    {{-- Funnel overview matching report colors --}}
    <table class="funnel">
        <tr>
            <td>
                <p class="funnel__rate c-green">{{ $pct($s['delivery_rate'] ?? 0) }}</p>
                <p class="funnel__label">Delivered</p>
                <p class="funnel__detail">{{ $n($s['delivered'] ?? 0) }} of {{ $n($s['recipients'] ?? 0) }}</p>
            </td>
            <td>
                <p class="funnel__rate c-blue">{{ $pct($s['open_rate'] ?? 0) }}</p>
                <p class="funnel__label">Opened</p>
                <p class="funnel__detail">{{ $n($s['unique_opens'] ?? 0) }} unique</p>
            </td>
            <td>
                <p class="funnel__rate c-purple">{{ $pct($s['click_rate'] ?? 0) }}</p>
                <p class="funnel__label">Clicked</p>
                <p class="funnel__detail">{{ $n($s['unique_clicks'] ?? 0) }} unique</p>
            </td>
        </tr>
    </table>

    <div class="section">
        <h2 class="section__title"><span>Delivery</span></h2>
        <table class="stat-grid">
            <tr>
                <td class="accent-slate">
                    <p class="stat-card__label">Recipients</p>
                    <p class="stat-card__value">{{ $n($s['recipients'] ?? 0) }}</p>
                </td>
                <td class="accent-green">
                    <p class="stat-card__label">Delivered</p>
                    <p class="stat-card__value c-green">{{ $n($s['delivered'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $pct($s['delivery_rate'] ?? 0) }}</p>
                </td>
                <td class="accent-purple">
                    <p class="stat-card__label">Failed</p>
                    <p class="stat-card__value c-purple">{{ $n($s['failed'] ?? 0) }}</p>
                </td>
                <td class="accent-red">
                    <p class="stat-card__label">Bounced</p>
                    <p class="stat-card__value c-red">{{ $n($s['bounced'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $pct($s['bounce_rate'] ?? 0) }}</p>
                </td>
            </tr>
        </table>
    </div>

    <div class="section">
        <h2 class="section__title"><span>Engagement</span></h2>
        <table class="stat-grid">
            <tr>
                <td class="accent-blue">
                    <p class="stat-card__label">Total opens</p>
                    <p class="stat-card__value c-blue">{{ $n($s['opens'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $n($s['unique_opens'] ?? 0) }} unique people</p>
                </td>
                <td class="accent-purple">
                    <p class="stat-card__label">Total clicks</p>
                    <p class="stat-card__value c-purple">{{ $n($s['clicks'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $n($s['unique_clicks'] ?? 0) }} unique people</p>
                </td>
                <td class="accent-blue">
                    <p class="stat-card__label">Click-to-open</p>
                    <p class="stat-card__value">{{ $pct($s['click_to_open_rate'] ?? 0) }}</p>
                    <p class="stat-card__sub">Of people who opened</p>
                </td>
                <td class="accent-slate">
                    <p class="stat-card__label">Complaints</p>
                    <p class="stat-card__value c-rose">{{ $n($s['complained'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $pct($s['complaint_rate'] ?? 0) }}</p>
                </td>
            </tr>
        </table>
    </div>

    <div class="section">
        <h2 class="section__title"><span>List health</span></h2>
        <table class="stat-grid">
            <tr>
                <td class="accent-orange" style="width: 33.33%;">
                    <p class="stat-card__label">Unsubscribes</p>
                    <p class="stat-card__value c-orange">{{ $n($s['unsubscribes'] ?? 0) }}</p>
                    <p class="stat-card__sub">{{ $pct($s['unsubscribe_rate'] ?? 0) }}</p>
                </td>
                <td class="accent-rose" style="width: 33.33%;">
                    <p class="stat-card__label">Spam reports</p>
                    <p class="stat-card__value c-rose">{{ $n($s['spam_reports'] ?? 0) }}</p>
                </td>
                <td class="accent-slate" style="width: 33.33%;">
                    <p class="stat-card__label">Sent</p>
                    <p class="stat-card__value">{{ $n($s['sent'] ?? 0) }}</p>
                </td>
            </tr>
        </table>
    </div>

    @if (($s['purchases'] ?? 0) > 0)
        @php
            $revBy = $s['revenue_by_currency'] ?? [];
            $revLabel = null;
            if (!empty($s['revenue_currency']) && isset($s['revenue_cents'])) {
                $revLabel = number_format(((int) $s['revenue_cents']) / 100, 2).' '.strtoupper((string) $s['revenue_currency']);
            } elseif (is_array($revBy) && count($revBy) > 0) {
                $parts = [];
                foreach ($revBy as $cur => $cents) {
                    $parts[] = number_format(((int) $cents) / 100, 2).' '.strtoupper((string) $cur);
                }
                $revLabel = implode(' · ', $parts);
            }
        @endphp
        <div class="section">
            <h2 class="section__title"><span>Revenue</span></h2>
            <table class="stat-grid">
                <tr>
                    <td class="accent-blue" style="width: 50%;">
                        <p class="stat-card__label">Attributed purchases</p>
                        <p class="stat-card__value c-blue">{{ $n($s['purchases'] ?? 0) }}</p>
                        <p class="stat-card__sub">Last-click within 7 days</p>
                    </td>
                    <td class="accent-purple" style="width: 50%;">
                        <p class="stat-card__label">Attributed revenue</p>
                        <p class="stat-card__value c-purple">{{ $revLabel ?? '—' }}</p>
                    </td>
                </tr>
            </table>
        </div>
    @endif

    @if (!empty($links))
        <div class="section">
            <h2 class="section__title"><span>Link performance</span></h2>
            <table class="links">
                <thead>
                    <tr>
                        <th>Link</th>
                        <th>Click rate</th>
                        <th>People</th>
                        <th>Clicks</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach ($links as $link)
                        @php
                            $url = (string) ($link['link_url'] ?? '');
                            $wrapUrl = preg_replace('/([\/\?&=._\-:%])/', "$1\u{200B}", $url);
                        @endphp
                        <tr>
                            <td class="link-url">{{ $wrapUrl }}</td>
                            <td class="link-rate">{{ $pct($link['click_rate'] ?? 0) }}</td>
                            <td>{{ $n($link['unique_clicks'] ?? 0) }}</td>
                            <td>{{ $n($link['clicks'] ?? 0) }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        </div>
    @endif

    <div class="footer">SwiftCampaign engagement report</div>
</body>
</html>
