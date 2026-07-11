<?php

namespace App\Http\Controllers;

use App\Support\SiteSeoPresenter;
use Illuminate\Http\JsonResponse;

class SiteSeoController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(SiteSeoPresenter::publicResponse());
    }
}
