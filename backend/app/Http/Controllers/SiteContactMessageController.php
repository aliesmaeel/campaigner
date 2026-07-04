<?php

namespace App\Http\Controllers;

use App\Models\SiteContactMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SiteContactMessageController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:120',
            'email' => 'required|email|max:255',
            'message' => 'required|string|max:5000',
        ]);

        SiteContactMessage::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'message' => $data['message'],
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['success' => true]);
    }
}
