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
