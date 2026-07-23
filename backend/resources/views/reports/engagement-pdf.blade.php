<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $title }}</title>
    <style>
        body {
            font-family: DejaVu Sans, sans-serif;
            font-size: 12px;
            color: #111827;
            margin: 32px;
        }
        h1 {
            font-size: 20px;
            margin: 0 0 4px;
        }
        .meta {
            color: #6b7280;
            margin-bottom: 24px;
            font-size: 11px;
        }
        h2 {
            font-size: 14px;
            margin: 24px 0 10px;
            border-bottom: 1px solid #e5e7eb;
            padding-bottom: 4px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 8px;
        }
        th, td {
            text-align: left;
            padding: 6px 8px;
            border-bottom: 1px solid #e5e7eb;
            vertical-align: top;
        }
        th {
            color: #6b7280;
            font-weight: 600;
            font-size: 10px;
            text-transform: uppercase;
        }
        .stats td:last-child,
        .rates td:last-child {
            text-align: right;
            font-weight: 600;
        }
        .campaigns li {
            margin-bottom: 4px;
        }
        .muted { color: #6b7280; }
        .link-url {
            max-width: 280px;
            word-break: break-all;
            font-size: 10px;
        }
    </style>
</head>
<body>
    <h1>{{ $title }}</h1>
    <p class="meta">Generated {{ $generated }}</p>

    @if (!empty($campaigns))
        <h2>Included campaigns ({{ count($campaigns) }})</h2>
        <ul class="campaigns">
            @foreach ($campaigns as $campaign)
                <li>
                    {{ $campaign['name'] }}
                    @if (!empty($campaign['sent_at']))
                        <span class="muted">— {{ \Illuminate\Support\Carbon::parse($campaign['sent_at'])->toFormattedDateString() }}</span>
                    @endif
                </li>
            @endforeach
        </ul>
    @endif

    <h2>Delivery</h2>
    <table class="stats">
        <tr><th>Metric</th><th>Value</th></tr>
        <tr><td>Recipients</td><td>{{ number_format($summary['recipients'] ?? 0) }}</td></tr>
        <tr><td>Delivered</td><td>{{ number_format($summary['delivered'] ?? 0) }} ({{ number_format($summary['delivery_rate'] ?? 0, 2) }}%)</td></tr>
        <tr><td>Failed</td><td>{{ number_format($summary['failed'] ?? 0) }}</td></tr>
        <tr><td>Bounced</td><td>{{ number_format($summary['bounced'] ?? 0) }} ({{ number_format($summary['bounce_rate'] ?? 0, 2) }}%)</td></tr>
        <tr><td>Complaints</td><td>{{ number_format($summary['complained'] ?? 0) }}</td></tr>
    </table>

    <h2>Engagement</h2>
    <table class="stats">
        <tr><th>Metric</th><th>Value</th></tr>
        <tr><td>Total opens</td><td>{{ number_format($summary['opens'] ?? 0) }}</td></tr>
        <tr><td>Unique opens</td><td>{{ number_format($summary['unique_opens'] ?? 0) }} ({{ number_format($summary['open_rate'] ?? 0, 2) }}%)</td></tr>
        <tr><td>Total clicks</td><td>{{ number_format($summary['clicks'] ?? 0) }}</td></tr>
        <tr><td>Unique clicks</td><td>{{ number_format($summary['unique_clicks'] ?? 0) }} ({{ number_format($summary['click_rate'] ?? 0, 2) }}%)</td></tr>
        <tr><td>Click-to-open</td><td>{{ number_format($summary['click_to_open_rate'] ?? 0, 2) }}%</td></tr>
        <tr><td>Unsubscribes</td><td>{{ number_format($summary['unsubscribes'] ?? 0) }} ({{ number_format($summary['unsubscribe_rate'] ?? 0, 2) }}%)</td></tr>
        <tr><td>Spam reports</td><td>{{ number_format($summary['spam_reports'] ?? 0) }}</td></tr>
    </table>

    @if (!empty($links))
        <h2>Link performance</h2>
        <table>
            <tr>
                <th>Link</th>
                <th>Click rate</th>
                <th>People</th>
                <th>Clicks</th>
            </tr>
            @foreach ($links as $link)
                <tr>
                    <td class="link-url">{{ $link['link_url'] }}</td>
                    <td>{{ number_format($link['click_rate'] ?? 0, 2) }}%</td>
                    <td>{{ number_format($link['unique_clicks'] ?? 0) }}</td>
                    <td>{{ number_format($link['clicks'] ?? 0) }}</td>
                </tr>
            @endforeach
        </table>
    @endif
</body>
</html>
