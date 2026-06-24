<?php

namespace Tests\Unit;

use App\Services\ContactNormalizationService;
use PHPUnit\Framework\TestCase;

class ContactNormalizationServiceTest extends TestCase
{
    private ContactNormalizationService $service;

    protected function setUp(): void
    {
        parent::setUp();
        $this->service = new ContactNormalizationService();
    }

    public function test_auto_detect_full_name_splits_into_first_and_last(): void
    {
        $result = $this->service->normalizePayload([
            'email' => 'test@example.com',
            'name' => 'John Doe',
        ]);

        $this->assertEquals('John', $result['first_name']);
        $this->assertEquals('Doe', $result['last_name']);
        $this->assertEquals('first_last', $result['name_format']);
    }

    public function test_auto_detect_first_last_name(): void
    {
        $result = $this->service->normalizePayload([
            'email' => 'test@example.com',
            'first_name' => 'Jane',
            'last_name' => 'Smith',
        ]);

        $this->assertEquals('Jane', $result['first_name']);
        $this->assertEquals('Smith', $result['last_name']);
        $this->assertEquals('first_last', $result['name_format']);
    }

    public function test_csv_header_mapping_and_row_mapping(): void
    {
        $headers = ['Email', 'First Name', 'Last Name', 'Mobile'];
        $mapping = $this->service->autoDetectHeaderMapping($headers);

        $row = ['jane@example.com', 'Jane', 'Smith', '555-1234'];
        $contact = $this->service->mapRowToContactData($row, $mapping);

        $this->assertEquals('jane@example.com', $contact['email']);
        $this->assertEquals('Jane', $contact['first_name']);
        $this->assertEquals('Smith', $contact['last_name']);
        $this->assertEquals('555-1234', $contact['phone']);
    }

    public function test_csv_full_name_column_splits(): void
    {
        $mapping = $this->service->autoDetectHeaderMapping(['email', 'name']);
        $contact = $this->service->mapRowToContactData(['bob@example.com', 'Bob Johnson'], $mapping);

        $this->assertEquals('Bob', $contact['first_name']);
        $this->assertEquals('Johnson', $contact['last_name']);
    }

    public function test_custom_field_mapping(): void
    {
        $mapping = [
            'email' => ['user_email'],
            'full_name' => ['full_name'],
            'phone' => ['contact_number'],
        ];

        $result = $this->service->normalizePayload([
            'user_email' => 'test@example.com',
            'full_name' => 'John Doe',
            'contact_number' => '555-1234',
        ], $mapping);

        $this->assertEquals('test@example.com', $result['email']);
        $this->assertEquals('John', $result['first_name']);
        $this->assertEquals('Doe', $result['last_name']);
        $this->assertEquals('555-1234', $result['phone']);
        $this->assertEquals('custom', $result['custom_fields']['field_mapping_used']);
    }

    public function test_preserves_raw_submission_in_custom_fields(): void
    {
        $raw = ['email' => 'test@example.com', 'name' => 'John', 'custom' => 'value'];
        $result = $this->service->normalizePayload($raw);

        $this->assertEquals($raw, $result['custom_fields']['raw_submission']);
    }

    public function test_company_and_business_type_land_in_custom_fields(): void
    {
        $result = $this->service->normalizePayload([
            'email' => 'ceo@acme.com',
            'name' => 'Alice Acme',
            'company' => 'Acme Corp',
            'business_type' => 'saas',
        ]);

        $this->assertEquals('Acme Corp', $result['custom_fields']['company']);
        $this->assertEquals('saas', $result['custom_fields']['business_type']);
    }

    public function test_business_type_alias_industry_is_detected(): void
    {
        $result = $this->service->normalizePayload([
            'email' => 'test@example.com',
            'industry' => 'healthcare',
        ]);

        $this->assertEquals('healthcare', $result['custom_fields']['business_type']);
    }

    public function test_message_maps_to_notes_and_subject_to_custom_fields(): void
    {
        $result = $this->service->normalizePayload([
            'email' => 'test@example.com',
            'subject' => 'Hello',
            'message' => 'Need a quote',
        ]);

        $this->assertEquals('Need a quote', $result['notes']);
        $this->assertEquals('Hello', $result['custom_fields']['subject']);
    }
}
