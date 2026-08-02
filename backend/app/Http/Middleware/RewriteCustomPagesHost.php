<?php

namespace App\Http\Middleware;

use App\Models\Workspace;
use Closure;
use Illuminate\Http\Request;

/**
 * Before routing: rewrite Host for active custom pages domains to the
 * workspace pages subdomain so Route::domain('{sub}.pages_domain') matches.
 */
class RewriteCustomPagesHost
{
    public function handle(Request $request, Closure $next)
    {
        $pagesDomain = strtolower((string) config('services.campaigner.pages_domain', 'pages.swiftcampaign.net'));
        $host = strtolower($request->getHost());

        if ($host === $pagesDomain || str_ends_with($host, '.'.$pagesDomain)) {
            return $next($request);
        }

        $workspace = Workspace::query()
            ->where('custom_domain', $host)
            ->where('custom_domain_status', 'active')
            ->first();

        if (! $workspace || ! $workspace->pages_subdomain) {
            return $next($request);
        }

        $rewritten = strtolower($workspace->pages_subdomain.'.'.$pagesDomain);
        $request->headers->set('Host', $rewritten);
        $request->attributes->set('pages_custom_domain', $host);
        $request->attributes->set('pages_workspace', $workspace);

        return $next($request);
    }
}
