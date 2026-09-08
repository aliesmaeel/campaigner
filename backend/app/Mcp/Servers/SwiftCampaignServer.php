<?php

namespace App\Mcp\Servers;

use App\Mcp\Tools\CreateCampaign;
use App\Mcp\Tools\CreateContact;
use App\Mcp\Tools\GetCampaignReport;
use App\Mcp\Tools\ListCampaigns;
use App\Mcp\Tools\ListContacts;
use App\Mcp\Tools\ListTags;
use App\Mcp\Tools\ListWorkspaces;
use App\Mcp\Tools\SendCampaign;
use Laravel\Mcp\Server;
use Laravel\Mcp\Server\Attributes\Instructions;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Version;

#[Name('SwiftCampaign')]
#[Version('1.0.0')]
#[Instructions(<<<'TXT'
SwiftCampaign is an email-marketing platform. Every tool except list_workspaces
takes a workspace_id; call list_workspaces first to discover the ids the user
can access and what they are allowed to do there. Tools respect the same
per-workspace permissions and plan limits as the web app, so a denied call is
a real restriction, not a transient error. send_campaign delivers real email
to real people — confirm with the user before calling it, and only when they
explicitly ask to send.
TXT)]
class SwiftCampaignServer extends Server
{
    protected array $tools = [
        ListWorkspaces::class,
        ListTags::class,
        ListContacts::class,
        CreateContact::class,
        ListCampaigns::class,
        GetCampaignReport::class,
        CreateCampaign::class,
        SendCampaign::class,
    ];
}
