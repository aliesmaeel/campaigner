<?php

use App\Mcp\Servers\SwiftCampaignServer;
use Laravel\Mcp\Facades\Mcp;

// OAuth discovery (RFC 9728 / RFC 8414) + dynamic client registration
// (POST /oauth/register). Authorization + token endpoints come from Passport.
Mcp::oauthRoutes();

// Streamable HTTP MCP endpoint. Bearer tokens are Passport access tokens
// carrying the mcp:use scope; per-tool workspace permissions are enforced
// inside each tool via App\Mcp\Concerns\ResolvesWorkspace.
Mcp::web('/mcp', SwiftCampaignServer::class)
    ->middleware(['auth:api', 'mcp.scope', 'throttle:120,1']);
