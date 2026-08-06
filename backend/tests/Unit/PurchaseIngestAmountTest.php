<?php

namespace Tests\Unit;

use App\Services\InboundContactService;
use App\Services\PurchaseAttributionService;
use App\Services\PurchaseIngestService;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class PurchaseIngestAmountTest extends TestCase
{
    private function service(): PurchaseIngestService
    {
        return new PurchaseIngestService(
            $this->createMock(InboundContactService::class),
            new PurchaseAttributionService(),
        );
    }

    public function test_amount_dollars_converts_to_cents(): void
    {
        $this->assertSame(4999, $this->service()->resolveAmountCents(['amount' => 49.99]));
    }

    public function test_amount_cents_preferred(): void
    {
        $this->assertSame(1234, $this->service()->resolveAmountCents([
            'amount' => 99.99,
            'amount_cents' => 1234,
        ]));
    }

    public function test_missing_amount_fails(): void
    {
        $this->expectException(ValidationException::class);
        $this->service()->resolveAmountCents(['email' => 'a@b.com']);
    }

    public function test_negative_amount_fails(): void
    {
        $this->expectException(ValidationException::class);
        $this->service()->resolveAmountCents(['amount' => -1]);
    }
}
