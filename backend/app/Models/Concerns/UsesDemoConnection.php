<?php

namespace App\Models\Concerns;

use App\Support\DemoContext;

trait UsesDemoConnection
{
    public function getConnectionName(): ?string
    {
        if (app(DemoContext::class)->isActive()) {
            return app(DemoContext::class)->connection();
        }

        return parent::getConnectionName();
    }
}
