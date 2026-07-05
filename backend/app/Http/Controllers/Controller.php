<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AuthorizesWorkspaceAccess;

abstract class Controller
{
    use AuthorizesWorkspaceAccess;
}
