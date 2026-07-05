<?php

namespace App\Http\Controllers;

use App\Models\Campaign;
use App\Models\User;
use App\Support\Demo;
use Database\Seeders\DemoWorkspaceSeeder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

class DemoController extends Controller
{
    public function bootstrap(Request $request): JsonResponse
    {
        if (!Demo::enabled()) {
            return response()->json(['message' => 'Demo is not available'], 503);
        }

        $user = Demo::demoUser();
        $workspace = Demo::demoWorkspace();

        if (!$user || !$workspace) {
            return response()->json([
                'message' => 'Demo workspace is not configured. Run: php artisan db:seed --class=DemoWorkspaceSeeder',
            ], 503);
        }

        $ttlMinutes = max(15, (int) config('services.demo.token_ttl_minutes', 120));
        $expiresAt = now()->addMinutes($ttlMinutes);

        PersonalAccessToken::where('tokenable_id', $user->id)
            ->where('tokenable_type', User::class)
            ->where('name', 'demo-session')
            ->delete();

        $tokenResult = $user->createToken('demo-session', ['demo']);
        $tokenResult->accessToken->forceFill(['expires_at' => $expiresAt])->save();

        return response()->json([
            'token' => $tokenResult->plainTextToken,
            'expires_at' => $expiresAt->toIso8601String(),
            'workspace' => [
                'id' => $workspace->id,
                'name' => $workspace->name,
                'slug' => $workspace->slug,
            ],
            'sent_campaign_id' => Campaign::on(Demo::connectionName())
                ->where('workspace_id', $workspace->id)
                ->where('name', DemoWorkspaceSeeder::SENT_CAMPAIGN_NAME)
                ->value('id'),
            'allowed_paths' => [
                'campaigns', 'contacts', 'tags', 'reports', 'templates',
                'members', 'usage', 'email-setup', 'integrations',
            ],
        ]);
    }
}
