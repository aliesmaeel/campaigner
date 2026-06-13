<?php

use App\Http\Controllers\AdminHorizonController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::get('/admin/queue/horizon-launch', [AdminHorizonController::class, 'horizonLaunchRedirect']);
