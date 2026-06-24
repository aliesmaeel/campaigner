<?php

namespace App\Http\Controllers;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSuppression;
use App\Services\EmailEngagementRecorder;
use App\Services\GdprService;
use Illuminate\Http\Request;

class PublicUnsubscribeController extends Controller
{
    public function __construct(
        private EmailEngagementRecorder $engagement,
        private GdprService $gdprService,
    ) {}

    public function show(Request $request, Contact $contact, Campaign $campaign)
    {
        if ($campaign->workspace_id !== $contact->workspace_id) {
            abort(404);
        }

        $contact->update([
            'unsubscribed_at' => now(),
            'is_active'       => false,
        ]);

        EmailSuppression::suppress($contact->email, 'manual', 'unsubscribe_link');

        $send = $contact->emailSends()
            ->where('campaign_id', $campaign->id)
            ->latest('id')
            ->first();

        $this->engagement->record(
            'unsubscribe',
            $send?->ses_message_id,
            $contact->email,
            [
                'occurred_at'  => now(),
                'campaign_id'  => $campaign->id,
                'contact_id'   => $contact->id,
                'meta'         => ['source' => 'link'],
            ],
        );

        $this->gdprService->withdrawConsent($contact);

        return view('unsubscribe', [
            'email'    => $contact->email,
            'campaign' => $campaign->name,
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
