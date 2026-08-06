<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Tests\Concerns\InteractsWithWorkspaces;

abstract class TestCase extends BaseTestCase
{
    use InteractsWithWorkspaces;
}
