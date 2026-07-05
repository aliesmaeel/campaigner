<?php

namespace App\Jobs;

use App\Mail\WorkspaceInvitationMail;
use App\Models\User;
use App\Models\WorkspaceInvitation;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendWorkspaceInvitation implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public int $invitationId,
        public int $inviterUserId,
    ) {}

    public function handle(): void
    {
        $invitation = WorkspaceInvitation::with('workspace')->find($this->invitationId);
        if (!$invitation || !$invitation->workspace) {
            return;
        }

        $inviter = User::find($this->inviterUserId);
        if (!$inviter) {
            return;
        }

        try {
            Mail::to($invitation->email)->send(
                new WorkspaceInvitationMail($invitation, $invitation->workspace, $inviter),
            );
        } catch (\Throwable $e) {
            Log::error('Workspace invitation email failed', [
                'invitation_id' => $invitation->id,
                'email' => $invitation->email,
                'error' => $e->getMessage(),
            ]);
            throw $e;
        }
    }
}
