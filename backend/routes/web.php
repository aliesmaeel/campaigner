<?php

use App\Http\Controllers\PublicUnsubscribeController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::get('/unsubscribe/{contact}/{campaign}', [PublicUnsubscribeController::class, 'show'])
    ->middleware('signed')
    ->name('unsubscribe.show');
