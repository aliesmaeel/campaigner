<?php

namespace App\Http\Controllers;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSuppression;
use App\Models\NewsletterRun;
use App\Services\EmailEngagementRecorder;
use App\Services\GdprService;
use Illuminate\Http\Request;

class PublicUnsubscribeController extends Controller
{
    public function __construct(
        private EmailEngagementRecorder $engagement,
        private GdprService $gdprService,
    ) {}

    public function show(Request $request, Contact $contact, int $campaign)
    {
        // Resolved loosely: previously-sent emails may reference a blast that no
        // longer exists, but the recipient must still be able to unsubscribe.
        return $this->unsubscribe($contact, Campaign::find($campaign), $campaign);
    }

    public function run(Request $request, Contact $contact, int $run)
    {
        return $this->unsubscribe($contact, NewsletterRun::find($run), $run);
    }

    /**
     * Unsubscribe for test emails sent to arbitrary addresses (no contact record).
     */
    public function test(Request $request, int $campaign)
    {
        $email = strtolower(trim((string) $request->query('email', '')));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            abort(404);
        }

        $blast = Campaign::find($campaign);
        if ($blast && !$blast->is_test) {
            abort(404);
        }

        EmailSuppression::suppress($email, 'manual', 'unsubscribe_link');

        $sendableType = $blast?->getMorphClass() ?? 'campaign';
        $sendableId   = $blast?->getKey() ?? $campaign;

        $send = \App\Models\EmailSend::query()
            ->where('sendable_type', $sendableType)
            ->where('sendable_id', $sendableId)
            ->where('email', $email)
            ->latest('id')
            ->first();

        $this->engagement->record(
            'unsubscribe',
            $send?->ses_message_id,
            $email,
            [
                'occurred_at'   => now(),
                'sendable_type' => $sendableType,
                'sendable_id'   => $blast?->getKey(),
                'workspace_id'  => $blast?->workspace_id ?? $send?->workspace_id,
                'contact_id'    => $send?->contact_id,
                'meta'          => ['source' => 'link', 'test_email' => true],
            ],
        );

        // If this address is also a workspace contact, unsubscribe them too.
        if ($blast) {
            $contact = Contact::query()
                ->where('workspace_id', $blast->workspace_id)
                ->where('email', $email)
                ->first();

            if ($contact) {
                $contact->update([
                    'unsubscribed_at' => now(),
                    'is_active'       => false,
                ]);
                $this->gdprService->withdrawConsent($contact);
            }
        }

        return view('unsubscribe', [
            'email'    => $email,
            'campaign' => $blast?->name ?? 'our mailing list',
        ]);
    }

    private function unsubscribe(Contact $contact, ?Sendable $blast, int $blastId)
    {
        if ($blast && $blast->workspace_id !== $contact->workspace_id) {
            abort(404);
        }

        $contact->update([
            'unsubscribed_at' => now(),
            'is_active'       => false,
        ]);

        EmailSuppression::suppress($contact->email, 'manual', 'unsubscribe_link');

        $sendableType = $blast?->getMorphClass();
        $sendableId   = $blast?->getKey() ?? $blastId;

        $send = $contact->emailSends()
            ->when($sendableType, fn ($q) => $q
                ->where('sendable_type', $sendableType)
                ->where('sendable_id', $sendableId))
            ->latest('id')
            ->first();

        $this->engagement->record(
            'unsubscribe',
            $send?->ses_message_id,
            $contact->email,
            [
                'occurred_at'   => now(),
                'sendable_type' => $sendableType,
                'sendable_id'   => $blast?->getKey(),
                'workspace_id'  => $contact->workspace_id,
                'contact_id'    => $contact->id,
                'meta'          => ['source' => 'link'],
            ],
        );

        $this->gdprService->withdrawConsent($contact);

        return view('unsubscribe', [
            'email'    => $contact->email,
            'campaign' => $blast?->name ?? 'our mailing list',
        ]);
    }

    public function showContact(Request $request, Contact $contact)
    {
        $contact->update([
            'unsubscribed_at' => now(),
            'is_active'       => false,
        ]);

        EmailSuppression::suppress($contact->email, 'manual', 'unsubscribe_link');
        $this->gdprService->withdrawConsent($contact);

        return view('unsubscribe', [
            'email'    => $contact->email,
            'campaign' => 'our mailing list',
        ]);
    }
}
