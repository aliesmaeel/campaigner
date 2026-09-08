<?php

namespace App\Providers;

use App\Contracts\QueryTranslationService;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\ContactDataRequest;
use App\Models\ContactImport;
use App\Models\ContactDivide;
use App\Models\ContactTag;
use App\Models\EmailTemplate;
use App\Models\GdprRetentionPolicy;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Models\AssistantExport;
use App\Models\User;
use App\Models\Workspace;
use App\Models\Workflow;
use App\Models\WorkspaceApiKey;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceUser;
use App\Services\Assistant\GeminiQueryTranslator;
use App\Services\Assistant\HeuristicQueryTranslator;
use App\Support\Demo;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Laravel\Passport\Passport;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(\App\Support\DemoContext::class);
        $this->app->singleton(\App\Services\PhpDnsResolver::class);
        $this->app->singleton(\App\Contracts\DnsResolver::class, function ($app) {
            if (config('services.dns_check.resolver') === 'system') {
                return $app->make(\App\Services\PhpDnsResolver::class);
            }

            return new \App\Services\PublicDnsResolver(
                $app->make(\App\Services\PhpDnsResolver::class),
            );
        });

        $this->app->singleton(QueryTranslationService::class, function ($app) {
            $driver = strtolower(trim((string) config('services.assistant.driver', 'heuristic')));
            if ($driver === '' || $driver === 'auto') {
                $driver = (string) config('services.assistant.gemini.api_key') !== '' ? 'gemini' : 'heuristic';
            }

            if ($driver === 'gemini') {
                return $app->make(GeminiQueryTranslator::class);
            }

            return $app->make(HeuristicQueryTranslator::class);
        });
    }

    public function boot(): void
    {
        Gate::define('viewPulse', fn (?User $user) => $user?->isSuperAdmin() ?? false);

        // OAuth for the MCP server. Access tokens are short-lived per the MCP
        // authorization spec; clients refresh silently. Consent page is the
        // published resources/views/mcp/authorize.blade.php.
        Passport::tokensExpireIn(now()->addDays(7));
        Passport::refreshTokensExpireIn(now()->addDays(90));
        Passport::authorizationView('mcp.authorize');

        Relation::enforceMorphMap([
            'campaign'       => Campaign::class,
            'newsletter_run' => NewsletterRun::class,
            'workflow'       => Workflow::class,
            'user'           => User::class,
        ]);

        $bindings = [
            'workspace' => Workspace::class,
            'campaign' => Campaign::class,
            'contact' => Contact::class,
            'tag' => ContactTag::class,
            'emailTemplate' => EmailTemplate::class,
            'workspaceUser' => WorkspaceUser::class,
            'invitation' => WorkspaceInvitation::class,
            'apiKey' => WorkspaceApiKey::class,
            'workflow' => Workflow::class,
            'newsletter' => Newsletter::class,
            'run' => NewsletterRun::class,
            'contactDataRequest' => ContactDataRequest::class,
            'policy' => GdprRetentionPolicy::class,
            'import' => ContactImport::class,
            'divide' => ContactDivide::class,
            'export' => AssistantExport::class,
        ];

        foreach ($bindings as $parameter => $modelClass) {
            Route::bind($parameter, function ($value) use ($modelClass) {
                return $this->resolveDemoModel($modelClass, $value);
            });
        }
    }

    /** @param class-string<Model> $modelClass */
    private function resolveDemoModel(string $modelClass, mixed $value): Model
    {
        // Resolve via bearer token if auth()->user() is not ready yet during binding.
        // Demo workspace IDs exist only on the demo connection (not the default DB).
        $user = Demo::resolveDemoUserFromRequest();
        if ($user && Demo::isDemoUser($user)) {
            Demo::activateContextIfDemoUser($user);

            return $modelClass::on(Demo::connectionName())
                ->where((new $modelClass)->getRouteKeyName(), $value)
                ->firstOrFail();
        }

        return $modelClass::query()
            ->where((new $modelClass)->getRouteKeyName(), $value)
            ->firstOrFail();
    }
}
