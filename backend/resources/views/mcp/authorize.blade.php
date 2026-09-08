{{--
    OAuth consent page for the MCP server (/oauth/authorize).

    Self-contained on purpose: the page laravel/mcp ships relies on @vite and a
    Tailwind build, but this app's frontend is the CRA SPA — there is no Vite
    manifest in CI or production, and the page would 500. Everything here is
    inline. Keep the form fields exactly as Passport expects them.
--}}
<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Authorize {{ $client->name }} · {{ config('app.name', 'SwiftCampaign') }}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg: #f8f9fa;
            --card: #ffffff;
            --border: #dee2e6;
            --text: #212529;
            --muted: #6c757d;
            --primary: #2355a7;
            --primary-hover: #1c468c;
            --accent: #f09e2e;
        }
        * { box-sizing: border-box; }
        html, body { margin: 0; background: var(--bg); color: var(--text); }
        body {
            font-family: 'Open Sans', system-ui, -apple-system, 'Segoe UI', sans-serif;
            font-size: 14px; line-height: 1.5;
            -webkit-font-smoothing: antialiased;
            min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
        }
        .card {
            width: 100%; max-width: 420px;
            background: var(--card); border: 1px solid var(--border); border-radius: 8px;
            padding: 28px;
        }
        .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; font-weight: 700; font-size: 15px; }
        .brand svg { width: 26px; height: 26px; color: var(--accent); flex-shrink: 0; }
        h1 { font-size: 20px; font-weight: 600; margin: 0 0 6px; line-height: 1.3; }
        .lead { margin: 0 0 20px; color: var(--muted); }
        .box { border: 1px solid var(--border); border-radius: 6px; padding: 12px 14px; margin-bottom: 14px; }
        .label { font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }
        ul { margin: 6px 0 0; padding-left: 18px; color: var(--muted); }
        li { margin: 4px 0; }
        .actions { display: flex; gap: 10px; margin-top: 22px; }
        .actions form { flex: 1; }
        .btn {
            width: 100%; padding: 9px 14px; border-radius: 6px; border: 1px solid transparent;
            font: inherit; font-weight: 600; cursor: pointer; line-height: 1.5;
        }
        .btn-primary { background: var(--primary); border-color: var(--primary); color: #fff; }
        .btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
        .btn-primary[disabled] { opacity: .7; cursor: default; }
        .btn-secondary { background: transparent; border-color: var(--border); color: var(--muted); }
        .btn-secondary:hover { background: var(--bg); color: var(--text); }
        .fine { margin: 16px 0 0; font-size: 12px; color: var(--muted); }
        .fine code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
    </style>
</head>
<body>
<main class="card">
    <div class="brand">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>
        </svg>
        {{ config('app.name', 'SwiftCampaign') }}
    </div>

    <h1>Allow {{ $client->name }} to use your account?</h1>
    <p class="lead">It will act as you, inside the workspaces you belong to, with the permissions you have there.</p>

    <div class="box">
        <div class="label">Signed in as</div>
        <div>{{ $user->email }}</div>
    </div>

    @if (count($scopes) > 0)
        <div class="box">
            <div class="label">This lets it</div>
            <ul>
                @foreach ($scopes as $scope)
                    <li>{{ $scope->description }}</li>
                @endforeach
            </ul>
        </div>
    @endif

    <div class="actions">
        <form method="POST" action="{{ route('passport.authorizations.deny') }}" id="denyForm">
            @csrf
            @method('DELETE')
            <input type="hidden" name="state" value="">
            <input type="hidden" name="client_id" value="{{ $client->id }}">
            <input type="hidden" name="auth_token" value="{{ $authToken }}">
            <button type="submit" class="btn btn-secondary">Cancel</button>
        </form>

        <form method="POST" action="{{ route('passport.authorizations.approve') }}" id="authorizeForm">
            @csrf
            <input type="hidden" name="state" value="">
            <input type="hidden" name="client_id" value="{{ $client->id }}">
            <input type="hidden" name="auth_token" value="{{ $authToken }}">
            <button type="submit" class="btn btn-primary" id="authorizeButton">Allow</button>
        </form>
    </div>

    <p class="fine">You can revoke this at any time from your AI app's connector settings. Sending a campaign always asks you to confirm first.</p>
</main>

<script>
    // Desktop clients open this page in a popup; close it once the redirect lands.
    document.addEventListener('DOMContentLoaded', function () {
        var form = document.getElementById('authorizeForm');
        var button = document.getElementById('authorizeButton');

        form.addEventListener('submit', function () {
            button.disabled = true;
            button.textContent = 'Allowing…';

            setTimeout(function () {
                var check = setInterval(function () {
                    if (!window.location.href.includes('/oauth/authorize') ||
                        window.location.search.includes('code=') ||
                        window.location.search.includes('error=')) {
                        clearInterval(check);
                        window.close();
                    }
                }, 100);
                setTimeout(function () { clearInterval(check); window.close(); }, 5000);
            }, 200);
        });

        document.getElementById('denyForm').addEventListener('submit', function () {
            setTimeout(function () { window.close(); }, 200);
        });
    });
</script>
</body>
</html>
