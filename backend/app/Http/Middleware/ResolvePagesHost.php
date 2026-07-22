<?php

namespace App\Http\Middleware;

use App\Models\Workspace;
use App\Support\PagesSubdomain;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ResolvePagesHost
{
    public function handle(Request $request, Closure $next): Response
    {
        $pagesDomain = strtolower((string) config('services.campaigner.pages_domain', 'pages.swiftcampaign.net'));
        $subdomain = strtolower((string) ($request->route('pages_subdomain') ?? ''));

        if ($subdomain === '') {
            $host = strtolower($request->getHost());
            if ($host === $pagesDomain || ! str_ends_with($host, '.'.$pagesDomain)) {
                abort(404);
            }
            $subdomain = substr($host, 0, -strlen('.'.$pagesDomain));
        }

        $subdomain = PagesSubdomain::normalize($subdomain);

        if ($subdomain === '' || str_contains($subdomain, '.') || PagesSubdomain::isReserved($subdomain)) {
            abort(404);
        }

        $workspace = Workspace::where('pages_subdomain', $subdomain)->first();
        if (! $workspace) {
            abort(404, 'Unknown site.');
        }

        $request->attributes->set('pages_workspace', $workspace);
        $request->attributes->set('pages_subdomain', $subdomain);

        return $next($request);
    }
}
