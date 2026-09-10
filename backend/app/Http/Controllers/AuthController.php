<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\Demo;
use App\Support\EmailHtml;
use App\Services\ReferralAttributionService;
use Illuminate\Auth\Events\Registered;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Socialite\Facades\Socialite;

class AuthController extends Controller
{
    public function signup(Request $request, ReferralAttributionService $referral)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => 'required|string|min:8|confirmed',
            'ref' => 'nullable|string|max:64',
        ]);

        $attrs = [
            'name' => $request->name,
            'email' => $request->email,
            'password' => Hash::make($request->password),
        ];

        $salesPersonId = $referral->resolveSalesPersonId($request->input('ref'));
        if ($salesPersonId) {
            $attrs['sales_person_id'] = $salesPersonId;
        }

        $user = User::create($attrs);

        event(new Registered($user));

        return response()->json([
            'user' => $user,
            'message' => 'Account created. Please verify your email before logging in.',
        ]);
    }

    public function login(Request $request)
    {
        $request->validate([
            'email' => 'required|string|email',
            'password' => 'required|string',
        ]);

        if (!Auth::attempt($request->only('email', 'password'))) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        $user = Auth::user();

        if (!$user->hasVerifiedEmail()) {
            Auth::logout();
            return response()->json([
                'message' => 'Email not verified. Please check your inbox.',
                'needs_verification' => true,
                'email' => $user->email,
            ], 403);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
        ]);
    }

    public function logout(Request $request)
    {
        $token = $request->user()?->currentAccessToken();
        if ($token) {
            $token->delete();
        }

        // Best-effort when this request carries a web session (Horizon / Pulse).
        $this->forgetWebSession($request);

        return response()->json(['message' => 'Logged out']);
    }

    /**
     * End the browser web session used by Horizon / Pulse launch.
     * SPA Bearer logout does not clear this cookie on its own.
     */
    /**
     * OAuth consent for the MCP server (/oauth/authorize) is a server-rendered
     * page that needs a web session, but users sign in through the SPA with a
     * Sanctum token. Mint a one-time URL that logs the web guard in and lands
     * on the original authorize URL — the same bridge Horizon/Pulse use.
     */
    public function webSessionToken(Request $request)
    {
        $user = $request->user();
        if (Demo::isDemoUser($user)) {
            return response()->json(['message' => 'Demo accounts cannot authorize external apps.'], 403);
        }

        $return = (string) $request->input('return', '');
        if (! self::isAllowedWebSessionReturn($return)) {
            return response()->json(['message' => 'Unsupported return path.'], 422);
        }

        $token = Str::random(64);
        Cache::put("web_session_launch:{$token}", [
            'user_id' => $user->id,
            'return' => $return,
        ], now()->addMinutes(2));

        return response()->json([
            'url' => url("/oauth/web-session?launch={$token}"),
        ]);
    }

    public function webSessionRedirect(Request $request)
    {
        $token = (string) $request->query('launch', '');
        $payload = $token !== '' ? Cache::pull("web_session_launch:{$token}") : null;

        abort_unless(is_array($payload), 403);

        $user = User::find($payload['user_id'] ?? null);
        abort_unless($user && ! Demo::isDemoUser($user), 403);

        $return = (string) ($payload['return'] ?? '');
        abort_unless(self::isAllowedWebSessionReturn($return), 403);

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return redirect($return);
    }

    /**
     * Guests hitting a session-only page (Passport's /oauth/authorize) are sent
     * to the SPA login with the intended path, so it can come back via the
     * web-session bridge once they have a token.
     */
    public function spaLogin(Request $request)
    {
        $intended = (string) $request->session()->pull('url.intended', '');
        $path = $intended !== '' ? (parse_url($intended, PHP_URL_PATH) ?? '') : '';
        $query = $intended !== '' ? (parse_url($intended, PHP_URL_QUERY) ?? '') : '';
        $return = $path.($query !== '' ? '?'.$query : '');

        $frontend = rtrim((string) config('services.frontend.url'), '/');
        $target = $frontend.'/login';
        if (self::isAllowedWebSessionReturn($return)) {
            $target .= '?return='.rawurlencode($return);
        }

        return redirect($target);
    }

    /** Only same-host OAuth authorize URLs may be reached through the bridge. */
    public static function isAllowedWebSessionReturn(string $return): bool
    {
        return $return !== ''
            && str_starts_with($return, '/oauth/authorize')
            && ! str_contains($return, '://')
            && ! str_starts_with($return, '//');
    }

    public function endMonitoringSession(Request $request)
    {
        $this->forgetWebSession($request);

        return response()->json(['message' => 'Monitoring session ended']);
    }

    private function forgetWebSession(Request $request): void
    {
        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
    }

    public function me(Request $request)
    {
        $user = $request->user();
        $memberships = $user->workspaceUsers()
            ->with('workspace:id,name,slug')
            ->get()
            ->map(function ($wu) {
                return [
                    'workspace' => $wu->workspace,
                    'role' => $wu->role,
                    'permissions' => $wu->effectivePermissions(),
                ];
            });

        $payload = [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'avatar_url' => $user->avatar_url,
            'is_super_admin' => (bool) $user->is_super_admin,
            'is_sales' => (bool) $user->is_sales,
            'email_verified_at' => $user->email_verified_at,
            'created_at' => $user->created_at,
            'memberships' => $memberships,
        ];

        if ($user->is_sales) {
            $frontend = rtrim(config('services.frontend.url'), '/');
            $payload['referral_code'] = $user->referral_code;
            $payload['referral_url'] = $user->referral_code
                ? "{$frontend}/signup?ref=".urlencode($user->referral_code)
                : null;
        }

        return response()->json($payload);
    }

    /** Storage prefix for avatars we host; Google-hosted avatar URLs are never touched. */
    private const AVATAR_DIR = 'avatars';

    public function updateAvatar(Request $request)
    {
        $request->validate([
            'avatar' => 'required|file|image|mimes:jpeg,jpg,png,gif,webp|max:2048',
        ]);

        $user = $request->user();
        $file = $request->file('avatar');
        $ext = strtolower($file->getClientOriginalExtension() ?: 'jpg');
        $path = $file->storeAs(self::AVATAR_DIR.'/'.$user->id, Str::uuid().'.'.$ext, 'public');

        $this->deleteHostedAvatar($user->avatar_url);
        $user->forceFill(['avatar_url' => EmailHtml::publicAssetUrl($path)])->save();

        return response()->json($user->fresh());
    }

    public function removeAvatar(Request $request)
    {
        $user = $request->user();
        $this->deleteHostedAvatar($user->avatar_url);
        $user->forceFill(['avatar_url' => null])->save();

        return response()->json($user->fresh());
    }

    /** Remove the file behind an avatar URL when it lives on our public disk. */
    private function deleteHostedAvatar(?string $url): void
    {
        if (! $url) {
            return;
        }
        $marker = '/storage/'.self::AVATAR_DIR.'/';
        $pos = strpos($url, $marker);
        if ($pos === false) {
            return;
        }
        Storage::disk('public')->delete(self::AVATAR_DIR.'/'.substr($url, $pos + strlen($marker)));
    }

    public function updateProfile(Request $request)
    {
        $request->validate([
            'name'  => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email,' . $request->user()->id,
        ]);

        $request->user()->update($request->only('name', 'email'));

        return response()->json($request->user()->fresh());
    }

    public function changePassword(Request $request)
    {
        $request->validate([
            'current_password' => 'required|string',
            'password' => 'required|string|min:8|confirmed',
        ]);

        $user = $request->user();

        if (!Hash::check($request->current_password, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The current password is incorrect.'],
            ]);
        }

        $user->update([
            'password' => Hash::make($request->password),
        ]);

        return response()->json(['message' => 'Password changed']);
    }

    public function forgotPassword(Request $request)
    {
        $request->validate([
            'email' => 'required|string|email',
        ]);

        Password::sendResetLink($request->only('email'));

        return response()->json(['message' => 'Password reset link sent']);
    }

    public function resetPassword(Request $request)
    {
        $request->validate([
            'token' => 'required|string',
            'email' => 'required|string|email',
            'password' => 'required|string|min:8|confirmed',
        ]);

        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function ($user, $password) {
                $user->forceFill([
                    'password' => Hash::make($password),
                ])->save();
            }
        );

        if ($status === Password::PASSWORD_RESET) {
            return response()->json(['message' => 'Password reset successfully']);
        }

        return response()->json(['message' => 'Invalid token'], 400);
    }

    public function verifyEmail(Request $request, int $id, string $hash)
    {
        $frontend = rtrim(config('services.frontend.url'), '/');

        if (!URL::hasValidSignature($request)) {
            return redirect("$frontend/login?verified=invalid");
        }

        $user = User::find($id);
        if (!$user) {
            return redirect("$frontend/login?verified=invalid");
        }

        if (!hash_equals(sha1($user->getEmailForVerification()), $hash)) {
            return redirect("$frontend/login?verified=invalid");
        }

        if (!$user->hasVerifiedEmail()) {
            $user->markEmailAsVerified();
            event(new Verified($user));
        }

        return redirect("$frontend/login?verified=1");
    }

    public function resendVerification(Request $request)
    {
        $request->validate(['email' => 'required|email']);
        $user = User::where('email', $request->email)->first();
        if ($user && !$user->hasVerifiedEmail()) {
            $user->sendEmailVerificationNotification();
        }
        return response()->json(['message' => 'If the account exists, a verification email has been sent.']);
    }

    public function redirectToGoogle(Request $request, ReferralAttributionService $referral)
    {
        $driver = Socialite::driver('google')->stateless();
        $code = $referral->normalizeCode($request->query('ref'));
        if ($code) {
            $driver = $driver->with([
                'state' => base64_encode(json_encode(['ref' => $code])),
            ]);
        }
        $url = $driver->redirect()->getTargetUrl();

        return response()->json(['url' => $url]);
    }

    public function googleCallback(Request $request, ReferralAttributionService $referral)
    {
        $frontend = rtrim(config('services.frontend.url'), '/');

        try {
            $googleUser = Socialite::driver('google')->stateless()->user();
        } catch (\Throwable $e) {
            return redirect("$frontend/login?google=failed");
        }

        $salesPersonId = null;
        $state = $request->query('state');
        if (is_string($state) && $state !== '') {
            $decoded = json_decode(base64_decode($state, true) ?: '', true);
            if (is_array($decoded) && ! empty($decoded['ref'])) {
                $salesPersonId = $referral->resolveSalesPersonId($decoded['ref']);
            }
        }

        $user = User::where('google_id', $googleUser->getId())
            ->orWhere('email', $googleUser->getEmail())
            ->first();

        if (!$user) {
            $attrs = [
                'name' => $googleUser->getName() ?: $googleUser->getNickname() ?: 'Google user',
                'email' => $googleUser->getEmail(),
                'password' => Hash::make(Str::random(40)),
                'google_id' => $googleUser->getId(),
                'avatar_url' => $googleUser->getAvatar(),
                'email_verified_at' => Carbon::now(),
            ];
            if ($salesPersonId) {
                $attrs['sales_person_id'] = $salesPersonId;
            }
            $user = User::create($attrs);
        } else {
            $update = [];
            if (!$user->google_id) $update['google_id'] = $googleUser->getId();
            if (!$user->avatar_url) $update['avatar_url'] = $googleUser->getAvatar();
            if (!$user->email_verified_at) $update['email_verified_at'] = Carbon::now();
            if ($update) $user->update($update);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        return redirect("$frontend/auth/google/callback?token=" . urlencode($token));
    }
}
