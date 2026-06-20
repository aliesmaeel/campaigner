<?php

namespace App\Support;

use App\Models\EmailSend;

class EmailSendResolver
{
    public static function findBySesEvent(?string $sesMessageId, string $email): ?EmailSend
    {
        $email = strtolower(trim($email));
        $sesMessageId = SesMessageIds::normalize($sesMessageId);

        if ($sesMessageId) {
            $send = EmailSend::where('email', $email)
                ->where('ses_message_id', $sesMessageId)
                ->first();

            if ($send) {
                return $send;
            }
        }

        if ($sesMessageId && SesMessageIds::isSesApiId($sesMessageId)) {
            $send = EmailSend::where('email', $email)
                ->whereIn('status', ['sent', 'queued'])
                ->orderByDesc('sent_at')
                ->orderByDesc('id')
                ->first();

            if ($send) {
                $send->update(['ses_message_id' => $sesMessageId]);

                return $send->fresh();
            }
        }

        return null;
    }
}
