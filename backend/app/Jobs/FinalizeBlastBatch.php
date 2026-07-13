<?php

namespace App\Jobs;

use Illuminate\Bus\Batch;

/**
 * Invokable finalize callback for Bus::batch()->finally().
 * Prefer this over an inline closure: SerializableClosure has
 * intermittently emptied closures that used static:: inside SendBlast.
 */
class FinalizeBlastBatch
{
    public function __construct(
        public string $type,
        public int|string $id,
        public ?string $onlyVariant = null,
    ) {}

    public function __invoke(Batch $batch): void
    {
        SendBlast::finalizeBlast($this->type, $this->id, $batch, $this->onlyVariant);
    }
}
