<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Mcp\Server\Registrar;
use Symfony\Component\HttpFoundation\Response;

/**
 * Require the mcp:use scope on the Passport token behind /mcp.
 *
 * Passport's own scope middleware calls the Passport HasApiTokens::token()
 * helper, which the User model cannot carry alongside Sanctum's trait (both
 * declare $accessToken). Sanctum's currentAccessToken() returns whatever the
 * guard attached — a Passport AccessToken here — so the check is done directly.
 */
class EnsureMcpScope
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->user()?->currentAccessToken();

        if ($token === null || ! $token->can(Registrar::OAUTH_SCOPE)) {
            return response()->json([
                'error' => 'insufficient_scope',
                'error_description' => 'This token does not carry the '.Registrar::OAUTH_SCOPE.' scope.',
            ], 403)->header(
                'WWW-Authenticate',
                'Bearer error="insufficient_scope", scope="'.Registrar::OAUTH_SCOPE.'"',
            );
        }

        return $next($request);
    }
}
