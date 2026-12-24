<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessSesWebhook;
use App\Support\SesSnsEnvelope;
use Aws\Sns\Message;
use Aws\Sns\MessageValidator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class SesWebhookController extends Controller
{
    public function handle(Request $request)
    {
        try {
            $message = Message::fromJsonString($request->getContent());
        } catch (\Throwable $e) {
            Log::warning('SES webhook: cannot parse SNS message', ['err' => $e->getMessage()]);
            return response()->json(['error' => 'invalid sns envelope'], 400);
        }

        try {
            (new MessageValidator())->validate($message);
        } catch (\Throwable $e) {
            Log::warning('SES webhook: SNS signature invalid', ['err' => $e->getMessage()]);
            return response()->json(['error' => 'invalid signature'], 403);
        }

        $type = $message['Type'] ?? null;

        if (in_array($type, ['SubscriptionConfirmation', 'UnsubscribeConfirmation'], true)) {
            return $this->confirmSubscription($message);
        }

        if ($type === 'Notification') {
            $payload = SesSnsEnvelope::sesPayload($request->getContent());
            if (!is_array($payload)) {
                return response()->json(['error' => 'invalid notification body'], 400);
            }

            // Ack SNS immediately so php artisan serve stays free for the UI.
            // Heavy DB work runs on Horizon workers instead.
            ProcessSesWebhook::dispatch($payload);

            return response()->json(['ok' => true]);
        }

        return response()->json(['ok' => true]);
    }

    private function confirmSubscription(Message $message)
    {
        $url = $message['SubscribeURL'] ?? null;
        if (!$url) {
            return response()->json(['error' => 'no SubscribeURL'], 400);
        }

        $ctx = stream_context_create(['http' => ['timeout' => 10]]);
        $ok = @file_get_contents($url, false, $ctx);

        if ($ok === false) {
            Log::error('SES webhook: failed to GET SubscribeURL', ['url' => $url]);
            return response()->json(['error' => 'subscribe failed'], 500);
        }

        Log::info('SES webhook: SNS subscription confirmed', ['topic' => $message['TopicArn'] ?? null]);
        return response()->json(['confirmed' => true]);
    }
}
