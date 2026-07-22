<?php

namespace App\Mail;

use App\Models\UsageMeter;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class PaygUsageAlertMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public User $user,
        public UsageMeter $meter,
        public string $threshold,
        public int $overageCostCents = 0,
    ) {}

    public function envelope(): Envelope
    {
        $subject = match ($this->threshold) {
            '80' => 'You have used 80% of your included email quota',
            '100' => 'You have used 100% of your included email quota',
            'spend_cap' => 'Your PAYG spend cap has been reached',
            default => 'Email usage alert',
        };

        return new Envelope(subject: $subject);
    }

    public function content(): Content
    {
        return new Content(
            htmlString: $this->buildHtml(),
        );
    }

    private function buildHtml(): string
    {
        $used = $this->meter->used_quantity;
        $included = $this->meter->included_quantity;
        $overage = $this->meter->overage_quantity;
        $cost = number_format($this->overageCostCents / 100, 2);

        $body = match ($this->threshold) {
            '80' => "You have used {$used} of {$included} included emails this period (80%+).",
            '100' => "You have used all {$included} included emails. Additional sends are billed as PAYG overage ({$overage} so far, \${$cost} accrued).",
            'spend_cap' => "Your PAYG spend cap has been reached (\${$cost} accrued). Further overage sends are blocked until the next period or you raise your cap.",
            default => "Usage update: {$used} / {$included} emails.",
        };

        $name = e($this->user->name ?: 'there');

        return <<<HTML
        <p>Hi {$name},</p>
        <p>{$body}</p>
        <p>You can review usage and PAYG settings in Billing → Subscription.</p>
        HTML;
    }
}
