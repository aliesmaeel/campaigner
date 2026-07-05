<?php

namespace App\Mail;

use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceInvitation;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class WorkspaceInvitationMail extends Mailable
{
    use Queueable;

    public function __construct(
        public WorkspaceInvitation $invitation,
        public Workspace $workspace,
        public User $inviter,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "You're invited to join {$this->workspace->name}",
        );
    }

    public function content(): Content
    {
        $frontend = rtrim(config('services.frontend.url'), '/');
        $acceptUrl = "{$frontend}/invite?token={$this->invitation->token}";

        return new Content(
            view: 'emails.workspace-invitation',
            with: [
                'workspaceName' => $this->workspace->name,
                'inviterName' => $this->inviter->name ?: $this->inviter->email,
                'role' => ucfirst($this->invitation->role),
                'inviteeEmail' => $this->invitation->email,
                'acceptUrl' => $acceptUrl,
                'expiresAt' => $this->invitation->expires_at?->toFormattedDateString() ?? 'soon',
            ],
        );
    }
}
