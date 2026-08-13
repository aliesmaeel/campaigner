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
use Illuminate\Http\Response;
use Illuminate\View\View;

class PublicUnsubscribeController extends Controller
{
    public function __construct(
        private EmailEngagementRecorder $engagement,
        private GdprService $gdprService,
    ) {}

    public function show(Request $request, Contact $contact, Campaign $campaign)
    {
        return $this->unsubscribe($request, $contact, $campaign, $campaign->id);
    }

    public function run(Request $request, Contact $contact, NewsletterRun $run)
    {
        return $this->unsubscribe($request, $contact, $run, $run->id);
    }

    /**
     * Unsubscribe for test emails sent to arbitrary addresses (no contact record).
     */
    public function test(Request $request, Campaign $campaign)
    {
        $email = strtolower(trim((string) $request->query('email', '')));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            abort(404);
        }

        if (! $campaign->is_test) {
            abort(404);
        }

        EmailSuppression::suppress($email, 'manual', 'unsubscribe_link');

        $sendableType = $campaign->getMorphClass();
        $sendableId   = $campaign->getKey();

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
                'sendable_id'   => $campaign->getKey(),
                'workspace_id'  => $campaign->workspace_id ?? $send?->workspace_id,
                'contact_id'    => $send?->contact_id,
                'meta'          => ['source' => $this->source($request), 'test_email' => true],
            ],
        );

        $contact = Contact::query()
            ->where('workspace_id', $campaign->workspace_id)
            ->where('email', $email)
            ->first();

        if ($contact) {
            $contact->update([
                'unsubscribed_at' => now(),
                'is_active'       => false,
            ]);
            $this->gdprService->withdrawConsent($contact);
        }

        return $this->respond($request, $email, $campaign->name ?? 'our mailing list');
    }

    private function unsubscribe(Request $request, Contact $contact, ?Sendable $blast, int $blastId)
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
                'meta'          => ['source' => $this->source($request)],
            ],
        );

        $this->gdprService->withdrawConsent($contact);

        return $this->respond($request, $contact->email, $blast?->name ?? 'our mailing list');
    }

    public function showContact(Request $request, Contact $contact)
    {
        $contact->update([
            'unsubscribed_at' => now(),
            'is_active'       => false,
        ]);

        EmailSuppression::suppress($contact->email, 'manual', 'unsubscribe_link');
        $this->gdprService->withdrawConsent($contact);

        return $this->respond($request, $contact->email, 'our mailing list');
    }

    private function source(Request $request): string
    {
        return $request->isMethod('POST') ? 'one_click' : 'link';
    }

    private function respond(Request $request, string $email, string $campaign): Response|View
    {
        if ($request->isMethod('POST')) {
            return response('', 200);
        }

        return view('unsubscribe', [
            'email'    => $email,
            'campaign' => $campaign,
        ]);
    }
}
