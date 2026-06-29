<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\ContactConsent;
use App\Models\ContactDataRequest;
use App\Models\EmailEngagementEvent;
use App\Models\GdprAuditLog;
use App\Models\Workspace;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class GdprService
{
    public function recordConsent(
        Contact $contact,
        bool $granted,
        string $method = 'form',
        ?string $formSource = null,
        ?string $ipAddress = null,
        ?string $userAgent = null,
        ?string $consentText = null,
        ?string $consentVersion = null,
    ): ContactConsent {
        $consent = ContactConsent::updateOrCreate(
            [
                'contact_id' => $contact->id,
                'consent_type' => 'marketing',
            ],
            [
                'workspace_id' => $contact->workspace_id,
                'granted' => $granted,
                'consent_text' => $consentText,
                'method' => $method,
                'form_source' => $formSource,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'consented_at' => $granted ? now() : null,
                'withdrawn_at' => $granted ? null : now(),
                'metadata' => [
                    'version' => $consentVersion ?? '1.0',
                    'language' => 'en',
                ],
            ]
        );

        $this->auditLog($contact->workspace_id, $contact->id, 'consent_given', [
            'consent_type' => 'marketing',
            'granted' => $granted,
            'method' => $method,
        ], triggeredBy: 'form_api', ipAddress: $ipAddress);

        return $consent;
    }

    public function initiateDataAccessRequest(Workspace $workspace, string $email): ContactDataRequest
    {
        return $this->createVerifiedRequest($workspace, $email, 'access');
    }

    public function initiateDeleteRequest(Workspace $workspace, string $email): ContactDataRequest
    {
        return $this->createVerifiedRequest($workspace, $email, 'deletion');
    }

    /**
     * @return array<string, mixed>|null
     */
    public function completeDataAccessRequest(ContactDataRequest $request, string $plainToken): ?array
    {
        if (! $this->tokenValid($request, $plainToken)) {
            return null;
        }

        $contact = Contact::where('workspace_id', $request->workspace_id)
            ->where('email', $request->email)
            ->first();

        if (! $contact) {
            $request->update(['status' => 'completed', 'completed_at' => now()]);

            return [];
        }

        $data = $this->exportContactData($contact);

        $request->update([
            'status' => 'completed',
            'completed_at' => now(),
            'response_data' => $data,
        ]);

        $this->auditLog($request->workspace_id, $contact->id, 'data_accessed', [
            'email' => $request->email,
            'request_id' => $request->id,
        ]);

        return $data;
    }

    public function completeDeleteRequest(ContactDataRequest $request, string $plainToken): bool
    {
        if (! $this->tokenValid($request, $plainToken)) {
            return false;
        }

        $contact = Contact::where('workspace_id', $request->workspace_id)
            ->where('email', $request->email)
            ->first();

        if (! $contact) {
            $request->update(['status' => 'completed', 'completed_at' => now()]);

            return true;
        }

        $this->auditLog(
            $request->workspace_id,
            $contact->id,
            'data_deleted',
            ['email' => $contact->email, 'data' => $contact->toArray()],
        );

        $contact->consents()->delete();
        $contact->delete();

        $request->update(['status' => 'completed', 'completed_at' => now()]);

        return true;
    }

    public function withdrawConsent(Contact $contact, string $consentType = 'marketing'): void
    {
        $contact->consents()
            ->where('consent_type', $consentType)
            ->update(['withdrawn_at' => now(), 'granted' => false]);

        $contact->update(['unsubscribed_at' => now()]);

        $this->auditLog($contact->workspace_id, $contact->id, 'consent_withdrawn', [
            'consent_type' => $consentType,
        ]);
    }

    public function hasActiveConsent(Contact $contact, string $type = 'marketing'): bool
    {
        return $contact->consents()
            ->where('consent_type', $type)
            ->where('granted', true)
            ->whereNull('withdrawn_at')
            ->exists();
    }

    /**
     * @param  array<string, mixed>  $details
     */
    public function auditLog(
        int $workspaceId,
        ?int $contactId,
        string $action,
        array $details,
        ?string $triggeredBy = null,
        ?string $ipAddress = null,
    ): void {
        GdprAuditLog::create([
            'workspace_id' => $workspaceId,
            'contact_id' => $contactId,
            'action' => $action,
            'details' => $details,
            'triggered_by' => $triggeredBy ?? 'system',
            'ip_address' => $ipAddress,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function exportContactData(Contact $contact): array
    {
        $engagement = EmailEngagementEvent::query()
            ->whereIn('email_send_id', $contact->emailSends()->pluck('id'))
            ->get(['event_type', 'occurred_at']);

        return [
            'contact' => [
                'id' => $contact->id,
                'email' => $contact->email,
                'first_name' => $contact->first_name,
                'last_name' => $contact->last_name,
                'phone' => $contact->phone,
                'subscribed_at' => $contact->subscribed_at,
                'unsubscribed_at' => $contact->unsubscribed_at,
                'custom_fields' => $contact->custom_fields,
                'created_at' => $contact->created_at,
                'updated_at' => $contact->updated_at,
            ],
            'consents' => $contact->consents()
                ->get(['consent_type', 'granted', 'consented_at', 'withdrawn_at'])
                ->toArray(),
            'emails_received' => $contact->emailSends()
                ->get(['sendable_type', 'sendable_id', 'status', 'created_at'])
                ->toArray(),
            'engagement' => $engagement->toArray(),
        ];
    }

    private function createVerifiedRequest(Workspace $workspace, string $email, string $type): ContactDataRequest
    {
        $token = Str::random(60);

        $request = ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $email,
            'request_type' => $type,
            'status' => 'pending',
            'verification_token' => hash('sha256', $token),
            'expires_at' => now()->addDays(30),
        ]);

        $verifyUrl = url("/api/gdpr/verify/{$token}");

        Mail::send('emails.gdpr-verification', [
            'workspace' => $workspace,
            'type' => $type,
            'link' => $verifyUrl,
        ], function ($message) use ($email, $workspace, $type) {
            $subject = $type === 'access'
                ? "Data access request - {$workspace->name}"
                : "Data deletion request - {$workspace->name}";
            $message->to($email)->subject($subject);
        });

        $this->auditLog($workspace->id, null, "data_{$type}_requested", [
            'email' => $email,
            'request_id' => $request->id,
        ]);

        return $request;
    }

    private function tokenValid(ContactDataRequest $request, string $plainToken): bool
    {
        return hash('sha256', $plainToken) === $request->verification_token
            && $request->status === 'pending'
            && $request->expires_at->isFuture();
    }

    public function applyRetentionPolicies(): int
    {
        $deleted = 0;
        $policies = \App\Models\GdprRetentionPolicy::where('is_active', true)->with('workspace')->get();

        foreach ($policies as $policy) {
            $workspace = $policy->workspace;
            if (! $workspace) {
                continue;
            }

            $cutoff = now()->subDays($policy->retention_days);
            $query = Contact::where('workspace_id', $workspace->id);

            if ($policy->policy_type === 'inactive_contact') {
                $query->where('updated_at', '<', $cutoff);
            } elseif ($policy->policy_type === 'unsubscribed') {
                $query->whereNotNull('unsubscribed_at')->where('unsubscribed_at', '<', $cutoff);
            } elseif ($policy->policy_type === 'all_contacts') {
                $query->where('created_at', '<', $cutoff);
            } else {
                continue;
            }

            foreach ($query->get() as $contact) {
                $this->auditLog($workspace->id, $contact->id, 'auto_deleted_retention', [
                    'policy_type' => $policy->policy_type,
                    'retention_days' => $policy->retention_days,
                ]);
                $contact->consents()->delete();
                $contact->delete();
                $deleted++;
            }
        }

        return $deleted;
    }
}
