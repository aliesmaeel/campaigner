<?php

namespace Tests\Feature;

use App\Jobs\SendBlast;
use App\Mcp\Servers\SwiftCampaignServer;
use App\Mcp\Tools\CreateContact;
use App\Mcp\Tools\ListContacts;
use App\Mcp\Tools\ListWorkspaces;
use App\Mcp\Tools\SendCampaign;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Passport;
use Tests\TestCase;

class McpServerTest extends TestCase
{
    use RefreshDatabase;

    private function rpc(string $method, array $params = [], int $id = 1): array
    {
        return ['jsonrpc' => '2.0', 'id' => $id, 'method' => $method, 'params' => $params];
    }

    private function mcpHeaders(): array
    {
        // Streamable HTTP clients send both; ReorderJsonAccept prefers JSON.
        return ['Accept' => 'application/json, text/event-stream'];
    }

    // ---- discovery + auth challenge -------------------------------------

    public function test_unauthenticated_request_gets_oauth_challenge(): void
    {
        $this->postJson('/mcp', $this->rpc('initialize'), $this->mcpHeaders())
            ->assertUnauthorized()
            ->assertHeader('WWW-Authenticate');

        $header = $this->postJson('/mcp', $this->rpc('initialize'), $this->mcpHeaders())
            ->headers->get('WWW-Authenticate');

        $this->assertStringContainsString('resource_metadata=', $header);
        $this->assertStringContainsString('/.well-known/oauth-protected-resource/mcp', $header);
    }

    public function test_protected_resource_metadata_points_at_this_server(): void
    {
        $this->getJson('/.well-known/oauth-protected-resource/mcp')
            ->assertOk()
            ->assertJsonPath('resource', url('/mcp'))
            ->assertJsonPath('authorization_servers.0', url('/'))
            ->assertJsonPath('scopes_supported.0', 'mcp:use');
    }

    public function test_authorization_server_metadata_advertises_pkce_and_registration(): void
    {
        $this->getJson('/.well-known/oauth-authorization-server')
            ->assertOk()
            ->assertJsonPath('authorization_endpoint', url('/oauth/authorize'))
            ->assertJsonPath('token_endpoint', url('/oauth/token'))
            ->assertJsonPath('registration_endpoint', url('/oauth/register'))
            ->assertJsonPath('code_challenge_methods_supported.0', 'S256');
    }

    public function test_dynamic_client_registration_creates_a_public_client(): void
    {
        $response = $this->postJson('/oauth/register', [
            'client_name' => 'Claude',
            'redirect_uris' => ['https://claude.ai/api/mcp/auth_callback'],
        ])->assertCreated()
            ->assertJsonPath('token_endpoint_auth_method', 'none')
            ->assertJsonPath('scope', 'mcp:use');

        $this->assertDatabaseHas('oauth_clients', [
            'id' => $response->json('client_id'),
            'name' => 'Claude',
        ]);
    }

    public function test_guest_on_authorize_page_is_bounced_to_spa_login_with_return(): void
    {
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
            name: 'Test client',
            redirectUris: ['http://localhost:9999/cb'],
            confidential: false,
            enableDeviceFlow: false,
        );

        $query = http_build_query([
            'client_id' => $client->id,
            'redirect_uri' => 'http://localhost:9999/cb',
            'response_type' => 'code',
            'scope' => 'mcp:use',
            'state' => 'xyz',
            'code_challenge' => str_repeat('a', 43),
            'code_challenge_method' => 'S256',
        ]);

        $authorize = '/oauth/authorize?'.$query;
        $first = $this->get($authorize);
        $first->assertRedirect(url('/oauth/sign-in'));

        $login = $this->get(url('/oauth/sign-in'));
        $target = $login->headers->get('Location');

        $this->assertStringStartsWith(rtrim(config('services.frontend.url'), '/').'/login?return=', $target);

        $returned = rawurldecode(substr($target, strpos($target, 'return=') + 7));
        $this->assertSame('/oauth/authorize', parse_url($returned, PHP_URL_PATH));
        parse_str((string) parse_url($returned, PHP_URL_QUERY), $got);
        parse_str($query, $want);
        $this->assertEquals($want, $got);
    }

    public function test_signed_in_user_sees_the_consent_page(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
            name: 'Claude Desktop',
            redirectUris: ['http://localhost:9999/cb'],
            confidential: false,
            enableDeviceFlow: false,
        );

        $this->actingAs($user, 'web')
            ->get('/oauth/authorize?'.http_build_query([
                'client_id' => $client->id,
                'redirect_uri' => 'http://localhost:9999/cb',
                'response_type' => 'code',
                'scope' => 'mcp:use',
                'state' => 'xyz',
                'code_challenge' => str_repeat('a', 43),
                'code_challenge_method' => 'S256',
            ]))
            ->assertOk()
            ->assertSee('Claude Desktop')
            ->assertSee($user->email)
            // Passport's approve/deny contract — the page must post these exactly.
            ->assertSee(route('passport.authorizations.approve'), false)
            ->assertSee(route('passport.authorizations.deny'), false)
            ->assertSee('name="auth_token"', false)
            ->assertSee('name="client_id" value="'.$client->id.'"', false);
    }

    public function test_web_session_bridge_logs_in_and_returns_to_authorize(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $mint = $this->actingAsUser($user)
            ->postJson('/api/auth/web-session', ['return' => '/oauth/authorize?client_id=1'])
            ->assertOk();

        $url = $mint->json('url');
        $this->assertStringContainsString('/oauth/web-session?launch=', $url);

        $this->app['auth']->forgetGuards();
        $this->get($url)->assertRedirect('/oauth/authorize?client_id=1');
        $this->assertTrue(auth('web')->check());
        $this->assertSame($user->id, auth('web')->id());

        // One-time: the same link must not work twice.
        $this->app['auth']->forgetGuards();
        $this->get($url)->assertForbidden();
    }

    /**
     * The SPA owns /login and /auth/* on a single-origin deploy. If these ever
     * move back there, nginx serves the React build and the OAuth flow breaks
     * silently in production while every other test still passes.
     */
    public function test_oauth_browser_routes_stay_off_spa_paths(): void
    {
        $this->assertSame(url('/oauth/sign-in'), route('login'));

        $paths = collect(app('router')->getRoutes()->getRoutes())
            ->map(fn ($route) => $route->uri())
            ->all();

        $this->assertNotContains('login', $paths);
        $this->assertNotContains('auth/web-session', $paths);
    }

    public function test_web_session_bridge_rejects_foreign_return_paths(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        foreach (['https://evil.example/x', '//evil.example', '/workspaces', ''] as $bad) {
            $this->actingAsUser($user)
                ->postJson('/api/auth/web-session', ['return' => $bad])
                ->assertStatus(422);
        }
    }

    // ---- transport ------------------------------------------------------

    public function test_token_without_mcp_scope_is_forbidden(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        Passport::actingAs($user, []);

        $this->postJson('/mcp', $this->rpc('initialize'), $this->mcpHeaders())
            ->assertForbidden()
            ->assertJsonPath('error', 'insufficient_scope');
    }

    public function test_scoped_token_can_initialize_and_list_tools(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        Passport::actingAs($user, ['mcp:use']);

        $init = $this->postJson('/mcp', $this->rpc('initialize', [
            'protocolVersion' => '2025-06-18',
            'capabilities' => [],
            'clientInfo' => ['name' => 'test', 'version' => '1'],
        ]), $this->mcpHeaders())->assertOk();

        $this->assertSame('SwiftCampaign', $init->json('result.serverInfo.name'));
        $session = $init->headers->get('MCP-Session-Id');

        $tools = $this->postJson('/mcp', $this->rpc('tools/list', [], 2), $this->mcpHeaders() + ['MCP-Session-Id' => $session])
            ->assertOk()
            ->json('result.tools');

        $names = array_column($tools, 'name');
        foreach (['list_workspaces', 'list_tags', 'list_contacts', 'create_contact', 'list_campaigns', 'get_campaign_report', 'create_campaign', 'send_campaign'] as $expected) {
            $this->assertContains($expected, $names);
        }

        $send = collect($tools)->firstWhere('name', 'send_campaign');
        $this->assertTrue($send['annotations']['destructiveHint']);
        $this->assertFalse($send['annotations']['readOnlyHint'] ?? false);
    }

    // ---- tools ----------------------------------------------------------

    public function test_list_workspaces_shows_owned_and_member_workspaces(): void
    {
        ['user' => $owner, 'workspace' => $own] = $this->createUserWithWorkspace(workspaceName: 'Mine');
        ['user' => $other, 'workspace' => $theirs] = $this->createUserWithWorkspace(workspaceName: 'Theirs');
        $this->addWorkspaceMemberUser($theirs, $owner, ['contacts.read']);

        SwiftCampaignServer::actingAs($owner)
            ->tool(ListWorkspaces::class)
            ->assertOk()
            ->assertSee('"name":"Mine","role":"owner"')
            ->assertSee('"name":"Theirs","role":"member"');

        // The other owner does not see a workspace they were never added to.
        SwiftCampaignServer::actingAs($other)
            ->tool(ListWorkspaces::class)
            ->assertOk()
            ->assertSee('Theirs')
            ->assertDontSee('Mine');
    }

    public function test_list_contacts_respects_workspace_permissions(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'jane@example.com']);
        $this->makeContact($workspace, ['email' => 'bob@example.com']);

        SwiftCampaignServer::actingAs($owner)
            ->tool(ListContacts::class, ['workspace_id' => $workspace->id, 'search' => 'jane'])
            ->assertOk()
            ->assertSee('jane@example.com')
            ->assertDontSee('bob@example.com');

        // A member without contacts.read gets a readable refusal, not data.
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member', ['campaigns.read']);
        SwiftCampaignServer::actingAs($member)
            ->tool(ListContacts::class, ['workspace_id' => $workspace->id])
            ->assertHasErrors()
            ->assertSee('contacts.read');

        // Not a member at all.
        ['user' => $stranger] = $this->createUserWithWorkspace();
        SwiftCampaignServer::actingAs($stranger)
            ->tool(ListContacts::class, ['workspace_id' => $workspace->id])
            ->assertHasErrors()
            ->assertSee('not a member');
    }

    public function test_create_contact_adds_a_subscribed_contact_with_tags(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        SwiftCampaignServer::actingAs($owner)
            ->tool(CreateContact::class, [
                'workspace_id' => $workspace->id,
                'email' => 'new@example.com',
                'first_name' => 'New',
                'tags' => ['Webinar'],
            ])
            ->assertOk()
            ->assertSee('new@example.com')
            ->assertSee('Webinar');

        $this->assertDatabaseHas('contacts', [
            'workspace_id' => $workspace->id,
            'email' => 'new@example.com',
            'is_active' => 1,
        ]);

        // Duplicate email is a validation error the model can read.
        SwiftCampaignServer::actingAs($owner)
            ->tool(CreateContact::class, ['workspace_id' => $workspace->id, 'email' => 'new@example.com'])
            ->assertHasErrors()
            ->assertSee('already exists');
    }

    public function test_send_campaign_enforces_every_gate_before_dispatching(): void
    {
        Bus::fake([SendBlast::class]);
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $owner, [
            'status' => 'draft',
            'content_html' => null,
            'from_email' => 'news@example.com',
        ]);

        $args = ['workspace_id' => $workspace->id, 'campaign_id' => $campaign->id, 'confirm' => true];

        // 1. explicit confirmation
        SwiftCampaignServer::actingAs($owner)
            ->tool(SendCampaign::class, array_merge($args, ['confirm' => false]))
            ->assertHasErrors()->assertSee('not confirmed');

        // 2. no content
        SwiftCampaignServer::actingAs($owner)
            ->tool(SendCampaign::class, $args)
            ->assertHasErrors()->assertSee('no email content');

        // 3. sending domain not verified
        $campaign->update(['content_html' => '<p>Hello</p>']);
        SwiftCampaignServer::actingAs($owner)
            ->tool(SendCampaign::class, $args)
            ->assertHasErrors()->assertSee('not verified');

        // 4. no recipients
        $this->enableSending($owner, 'example.com');
        SwiftCampaignServer::actingAs($owner)
            ->tool(SendCampaign::class, $args)
            ->assertHasErrors();

        Bus::assertNotDispatched(SendBlast::class);

        // 5. everything in place -> queued
        $this->makeContact($workspace, ['email' => 'reader@example.com', 'subscribed_at' => now(), 'is_active' => true]);
        SwiftCampaignServer::actingAs($owner)
            ->tool(SendCampaign::class, $args)
            ->assertOk()
            ->assertSee('queued');

        Bus::assertDispatched(SendBlast::class);
        $this->assertNotNull($campaign->fresh()->sending_started_at);
    }

    public function test_member_without_send_permission_cannot_send(): void
    {
        Bus::fake([SendBlast::class]);
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($owner);
        $campaign = $this->makeCampaign($workspace, $owner, ['status' => 'draft', 'content_html' => '<p>x</p>']);
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member', ['campaigns.read', 'campaigns.write']);

        SwiftCampaignServer::actingAs($member)
            ->tool(SendCampaign::class, ['workspace_id' => $workspace->id, 'campaign_id' => $campaign->id, 'confirm' => true])
            ->assertHasErrors()
            ->assertSee('campaigns.send');

        Bus::assertNotDispatched(SendBlast::class);
    }

    /** Add an existing user (not a fresh factory user) as a member. */
    private function addWorkspaceMemberUser($workspace, $user, ?array $permissions = null): void
    {
        \App\Models\WorkspaceUser::create([
            'user_id' => $user->id,
            'workspace_id' => $workspace->id,
            'role' => 'member',
            'permissions' => $permissions,
            'joined_at' => now(),
        ]);
    }
}
