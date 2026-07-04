<?php

namespace App\Http\Controllers;

use App\Models\SiteContactMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminSiteContactMessageController extends Controller
{
    public function index(): JsonResponse
    {
        $messages = SiteContactMessage::query()
            ->orderByDesc('created_at')
            ->get();

        return response()->json($messages);
    }

    public function markRead(SiteContactMessage $siteContactMessage): JsonResponse
    {
        if (! $siteContactMessage->read_at) {
            $siteContactMessage->update(['read_at' => now()]);
        }

        return response()->json($siteContactMessage->fresh());
    }

    public function toggleRead(SiteContactMessage $siteContactMessage): JsonResponse
    {
        $siteContactMessage->update([
            'read_at' => $siteContactMessage->read_at ? null : now(),
        ]);

        return response()->json($siteContactMessage->fresh());
    }

    public function destroy(SiteContactMessage $siteContactMessage): JsonResponse
    {
        $siteContactMessage->delete();

        return response()->json(['success' => true]);
    }
}
