<?php

namespace App\Support;

class DemoContext
{
    private bool $active = false;

    public function activate(): void
    {
        $this->active = true;
    }

    public function deactivate(): void
    {
        $this->active = false;
    }

    public function isActive(): bool
    {
        return $this->active;
    }

    public function connection(): string
    {
        return Demo::connectionName();
    }
}
