<?php

namespace App\Http\Controllers;

use App\Services\DeliverabilityScoreService;
use App\Services\SesDomainVerificationService;
use App\Support\Demo;
use App\Support\DemoUsage;
use App\Support\WorkspaceSending;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Account-level sending domain (SES) — one setup per customer, shared by all their workspaces.
 */
class SendingDomainController extends Controller
{
    public function __construct(
        private SesDomainVerificationService $ses,
        private DeliverabilityScoreService $deliverabilityScores,
    ) {}

    public function show(Request $request): JsonResponse
    {
        if (Demo::isDemoUser($request->user())) {
            return response()->json(DemoUsage::sendingDomainStatus());
        }

        $this->authorizeAccountPermission('sending.read');

        $user = $request->user()->fresh();

        return response()->json($this->ses->statusForUser($user));
    }

    public function deliverability(Request $request): JsonResponse
    {
        if (Demo::isDemoUser($request->user())) {
            return response()->json([
                'latest' => null,
                'history' => [],
            ]);
        }

        $this->authorizeAccountPermission('sending.read');

        $days = max(1, min(90, (int) $request->query('days', 30)));

        return response()->json(
            $this->deliverabilityScores->historyForUser($request->user(), $days)
        );
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeAccountPermission('sending.write');

        $user = $request->user();

        $request->validate([
            'domain' => 'required|string|max:255',
        ]);

        $domain = WorkspaceSending::normalizeDomain($request->domain);

        if (!WorkspaceSending::isValidDomain($domain)) {
            return response()->json([
                'message' => 'Enter a valid domain (e.g. yourbrand.com or mail.yourbrand.com).',
                'errors'  => ['domain' => ['Invalid domain format.']],
            ], 422);
        }

        try {
            $status = $this->ses->startVerification($user, $domain);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }

        return response()->json($status, 201);
    }

    public function updateSender(Request $request): JsonResponse
    {
        $this->authorizeAccountPermission('sending.write');

        $user = $request->user();

        $request->validate([
            'ses_sender_name'  => 'nullable|string|max:255',
            'ses_sender_email' => 'nullable|email|max:255',
        ]);

        if ($request->filled('ses_sender_email') && $user->ses_domain) {
            if (!WorkspaceSending::emailMatchesDomain($request->ses_sender_email, $user->ses_domain)) {
                return WorkspaceSending::fromEmailDomainError(
                    $request->ses_sender_email,
                    $user->ses_domain
                );
            }
        }

        $user->update($request->only(['ses_sender_name', 'ses_sender_email']));

        return response()->json($this->ses->statusForUser($user->fresh()));
    }
}
