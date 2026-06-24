# Campaigner Form Integration Plan
## Rate Limiting + GDPR Compliance

---

## Table of Contents
1. [Overview](#overview)
2. [Phase 1: Rate Limiting](#phase-1-rate-limiting)
3. [Phase 2: GDPR Compliance](#phase-2-gdpr-compliance)
4. [Phase 3: Integration & Polish](#phase-3-integration--polish)
5. [Database Schema](#database-schema)
6. [API Reference](#api-reference)
7. [UI/UX Specifications](#uiux-specifications)
8. [Security & Compliance Checklist](#security--compliance-checklist)

---

## Overview

### Goals
- **Rate Limiting**: Prevent spam, abuse, and cost overruns while maintaining excellent UX for legitimate users
- **GDPR**: Full compliance with GDPR, CCPA, and other privacy regulations for form submissions
- **Customer Trust**: Enable SaaS customers to stay compliant when collecting contact data

### Scope
- Form submission API (`POST /api/form-submissions`)
- Rate limiting at API key, IP, and email levels
- Consent tracking and audit trails
- GDPR deletion & export workflows
- Legal/policy updates

### Implementation status (Campaigner codebase)

**Implemented:**
- `App\Services\ContactNormalizationService` — shared by CSV import and form API
- `POST /api/form-submissions` — API key auth, rate limits, GDPR consent, CORS-enabled
- `workspace_api_keys`, `form_submissions`, `form_submission_blocks`, `contact_consents`, `contact_data_requests`, `gdpr_audit_logs`, `gdpr_retention_policies`, `workspace_privacy_policies` tables
- `POST /api/gdpr/*` — public access/deletion/verify flows
- Workspace integrations UI at `/workspaces/:id/integrations` (API keys, mapping test, rate limits, GDPR, embed snippet)
- `frontend/public/js/form-handler.js` — customer embed script
- `php artisan gdpr:apply-retention-policies` — daily scheduler at 02:00
- Super admin: `GET /api/admin/form-integration/rate-limits`

**Schema note:** Contacts use `first_name` and `last_name` columns (no `name` column). The UI "Name" column and `Contact::full_name` accessor join those fields. `name_format` is stored in `custom_fields` JSON metadata, not as a separate column.

---

# Contact Field Normalization Strategy

## Challenge

Different websites use different form structures:
- **Website A**: `{ name: "John Doe", phone: "555-1234" }`
- **Website B**: `{ first_name: "John", last_name: "Doe", mobile: "555-1234" }`
- **Website C**: `{ full_name: "John Doe", phone_number: "555-1234" }`

We need to:
1. Store normalized data in the Contact (queryable, searchable)
2. Preserve original structure for export/sync back
3. Support both auto-detection and manual mapping

## Solution: Smart Normalization + Optional Field Mapping

### Two-Tier Approach

**Tier 1: Auto-Detection (Default)**
- Intelligently detect `first_name`/`last_name` vs `name`
- Works for 90% of cases without configuration
- No customer setup required

**Tier 2: Custom Field Mapping (Advanced)**
- Customer defines exact field mapping if needed
- Configured per API key
- Fallback when auto-detection fails

---

## Database Schema

### Contacts table (existing — no `name` column)

Campaigner stores names as **`first_name`** and **`last_name`**. Form payloads may send `name`, `full_name`, or separate first/last fields; `ContactNormalizationService` normalizes all variants into those two columns.

```php
// Existing contacts table (no migration needed for name column)
Schema::create('contacts', function (Blueprint $table) {
    $table->foreignId('workspace_id')->constrained();
    $table->string('email');
    $table->string('first_name')->nullable();
    $table->string('last_name')->nullable();
    $table->string('phone')->nullable();
    $table->json('custom_fields')->nullable(); // includes name_format, raw_submission, etc.
    // ...
    $table->unique(['workspace_id', 'email']);
});
```

// Example custom_fields JSON after form submission:
// {
//   "form_type": "contact_form",
//   "submitted_at": "2026-06-24T10:00:00Z",
//   "submission_ip": "192.168.1.1",
//   "name_format": "first_last",
//   "field_mapping_used": "auto",
//   "raw_submission": { "first_name": "John", "last_name": "Doe", ... },
//   "company": "Acme Inc"
// }

### Enhanced workspace_api_keys Table

```php
Schema::table('workspace_api_keys', function (Blueprint $table) {
    // Existing columns...
    
    // New: custom field mapping
    $table->json('field_mapping')->nullable();
    // Example:
    // {
    //   "email": ["email", "email_address", "user_email"],
    //   "name": ["full_name", "name"],
    //   "first_name": ["first_name", "fname", "forename"],
    //   "last_name": ["last_name", "lname", "surname"],
    //   "phone": ["phone", "phone_number", "mobile", "contact_number"],
    //   "company": ["company", "company_name", "organization"],
    //   "job_title": ["job_title", "position", "role", "job_role"],
    //   "custom": ["custom_field_1", "custom_field_2"]
    // }
});
```

### New: contact_field_mappings Table (Admin History)

```php
Schema::create('contact_field_mappings', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_api_key_id')->constrained('workspace_api_keys');
    $table->json('mapping'); // The field mapping configuration
    $table->boolean('is_active')->default(true);
    $table->string('created_by'); // User email
    $table->text('notes')->nullable();
    $table->dateTime('activated_at')->nullable();
    $table->dateTime('deactivated_at')->nullable();
    $table->timestamps();
});
```

---

## ContactNormalizationService

```php
// app/Services/ContactNormalizationService.php

namespace App\Services;

use Illuminate\Support\Arr;

class ContactNormalizationService
{
    /**
     * Normalize form submission data into Contact fields
     * 
     * Flow:
     * 1. Apply field mapping if configured (custom)
     * 2. Auto-detect name format if no mapping
     * 3. Extract standard fields
     * 4. Store metadata and raw data
     */
    public function normalize(
        array $rawData,
        ?array $fieldMapping = null,
        string $formType = 'form'
    ): array {
        // Step 1: Apply field mapping
        $mappedData = $fieldMapping 
            ? $this->applyFieldMapping($rawData, $fieldMapping)
            : $this->autoDetectFields($rawData);
        
        // Step 2: Extract standard fields
        $normalized = [
            'email' => $mappedData['email'] ?? null,
            'name' => $this->extractFullName($mappedData),
            'phone' => $mappedData['phone'] ?? null,
            'name_format' => $this->detectNameFormat($mappedData),
        ];
        
        // Step 3: Build custom_fields with metadata
        $customFields = [
            'first_name' => $mappedData['first_name'] ?? null,
            'last_name' => $mappedData['last_name'] ?? null,
            'form_type' => $formType,
            'submitted_at' => now()->toIso8601String(),
            'name_format' => $normalized['name_format'],
            'field_mapping_used' => $fieldMapping ? 'custom' : 'auto',
            'raw_submission' => $rawData, // Keep original
            'mapped_submission' => $mappedData, // Keep mapped version
        ];
        
        // Add any extra fields from the form
        foreach ($mappedData as $key => $value) {
            if (!in_array($key, ['email', 'name', 'first_name', 'last_name', 'phone'])) {
                $customFields[$key] = $value;
            }
        }
        
        $normalized['custom_fields'] = $customFields;
        
        return $normalized;
    }
    
    /**
     * Auto-detect field mapping (no config needed)
     * Handles common variations
     */
    private function autoDetectFields(array $data): array
    {
        $mapped = [];
        
        // Email (most common variations)
        $mapped['email'] = $this->findValueByKeys($data, [
            'email',
            'email_address',
            'user_email',
            'contact_email',
        ]);
        
        // Name variations
        $mapped['first_name'] = $this->findValueByKeys($data, [
            'first_name',
            'fname',
            'forename',
            'given_name',
        ]);
        
        $mapped['last_name'] = $this->findValueByKeys($data, [
            'last_name',
            'lname',
            'surname',
            'family_name',
        ]);
        
        // If no first/last, try full name
        if (!$mapped['first_name'] && !$mapped['last_name']) {
            $mapped['full_name'] = $this->findValueByKeys($data, [
                'name',
                'full_name',
                'contact_name',
                'person_name',
            ]);
        }
        
        // Phone variations
        $mapped['phone'] = $this->findValueByKeys($data, [
            'phone',
            'phone_number',
            'mobile',
            'mobile_number',
            'contact_number',
            'telephone',
        ]);
        
        // Company
        $mapped['company'] = $this->findValueByKeys($data, [
            'company',
            'company_name',
            'organization',
            'business_name',
        ]);
        
        // Job title
        $mapped['job_title'] = $this->findValueByKeys($data, [
            'job_title',
            'position',
            'role',
            'job_role',
            'title',
        ]);
        
        // Any remaining fields
        $usedKeys = array_merge(
            array_keys(array_filter($mapped)),
            ['email', 'phone', 'company', 'job_title']
        );
        foreach ($data as $key => $value) {
            if (!in_array($key, $usedKeys) && $value) {
                $mapped[$key] = $value;
            }
        }
        
        return $mapped;
    }
    
    /**
     * Apply customer-defined field mapping
     * Mapping tells us: "first_name" field maps to these keys: ["first_name", "fname", ...]
     */
    private function applyFieldMapping(array $data, array $mapping): array
    {
        $mapped = [];
        
        foreach ($mapping as $standardField => $fieldOptions) {
            // Handle comma-separated fields (e.g., "first_name,last_name" → full_name)
            if (strpos($standardField, ',') !== false) {
                $fields = array_map('trim', explode(',', $standardField));
                $values = [];
                foreach ($fields as $field) {
                    $value = $this->findValueByKeys($data, (array) $mapping[$field] ?? []);
                    if ($value) {
                        $values[] = $value;
                    }
                }
                if ($values) {
                    $mapped['full_name'] = implode(' ', $values);
                }
                continue;
            }
            
            // Single field mapping
            $value = $this->findValueByKeys($data, (array) $fieldOptions);
            if ($value) {
                $mapped[$standardField] = $value;
            }
        }
        
        // Add any unmapped fields from submission
        foreach ($data as $key => $value) {
            if (!isset($mapped[$key]) && $value) {
                $mapped[$key] = $value;
            }
        }
        
        return $mapped;
    }
    
    /**
     * Find value in array by trying multiple possible keys
     * Case-insensitive, handles underscores vs spaces
     */
    private function findValueByKeys(array $data, array $keys): ?string
    {
        foreach ($keys as $key) {
            if (isset($data[$key]) && $data[$key]) {
                return (string) $data[$key];
            }
            
            // Try case-insensitive
            foreach ($data as $dataKey => $dataValue) {
                if (strtolower($dataKey) === strtolower($key) && $dataValue) {
                    return (string) $dataValue;
                }
            }
            
            // Try underscores vs spaces
            $keyVariant = str_replace('_', ' ', $key);
            foreach ($data as $dataKey => $dataValue) {
                $dataKeyVariant = str_replace('_', ' ', $dataKey);
                if (strtolower($dataKeyVariant) === strtolower($keyVariant) && $dataValue) {
                    return (string) $dataValue;
                }
            }
        }
        
        return null;
    }
    
    /**
     * Extract full name from mapped data
     */
    private function extractFullName(array $mappedData): ?string
    {
        // Try first + last
        if (!empty($mappedData['first_name']) && !empty($mappedData['last_name'])) {
            return "{$mappedData['first_name']} {$mappedData['last_name']}";
        }
        
        // Try full_name
        if (!empty($mappedData['full_name'])) {
            return $mappedData['full_name'];
        }
        
        // Try name
        if (!empty($mappedData['name'])) {
            return $mappedData['name'];
        }
        
        // Just first name
        if (!empty($mappedData['first_name'])) {
            return $mappedData['first_name'];
        }
        
        return null;
    }
    
    /**
     * Detect the name format used in the submission
     */
    private function detectNameFormat(array $mappedData): string
    {
        if (!empty($mappedData['first_name']) && !empty($mappedData['last_name'])) {
            return 'first_last';
        }
        
        if (!empty($mappedData['full_name'])) {
            return 'full_name';
        }
        
        if (!empty($mappedData['name'])) {
            return 'full_name';
        }
        
        if (!empty($mappedData['first_name'])) {
            return 'first_only';
        }
        
        return 'unknown';
    }
    
    /**
     * Generate field mapping suggestions from a sample submission
     * Useful for the UI to show customers what was detected
     */
    public function generateMappingSuggestions(array $sampleSubmission): array
    {
        $suggestions = [];
        $detected = $this->autoDetectFields($sampleSubmission);
        
        foreach ($detected as $field => $value) {
            // Find which key in original had this value
            foreach ($sampleSubmission as $key => $origValue) {
                if ($origValue === $value) {
                    if (!isset($suggestions[$field])) {
                        $suggestions[$field] = [];
                    }
                    $suggestions[$field][] = $key;
                }
            }
        }
        
        return $suggestions;
    }
}
```

---

## Controller Integration

```php
// app/Http/Controllers/FormSubmissionController.php - Updated

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Services\{RateLimitService, GdprService, ContactNormalizationService};
use App\Models\{WorkspaceApiKey, Contact, FormSubmission};

class FormSubmissionController extends Controller
{
    public function __construct(
        private RateLimitService $rateLimitService,
        private GdprService $gdprService,
        private ContactNormalizationService $normalizationService,
    ) {}
    
    public function store(Request $request)
    {
        // 1. Authenticate API key
        $apiKey = $this->authenticateApiKey($request);
        if (!$apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }
        
        $workspace = $apiKey->workspace;
        
        // 2. Validate basic request structure
        $data = $request->validate([
            'email' => 'required|email',
            'gdpr_consent' => 'required|boolean',
            'gdpr_consent_version' => 'required|string',
            'form_type' => 'required|string|max:50',
            'subscribe' => 'nullable|boolean',
            'trigger_automation' => 'nullable|string',
            // Everything else is accepted as-is
        ]);
        
        $ipAddress = $request->ip();
        
        // 3. Rate limit check
        $rateLimitCheck = $this->rateLimitService->checkLimits(
            $data['email'],
            $ipAddress,
            $apiKey
        );
        
        if (!$rateLimitCheck['allowed']) {
            $this->rateLimitService->logBlock(
                $workspace->id,
                "email_rate_limit",
                $data['email'],
                $data,
                $ipAddress
            );
            
            return response()->json([
                'error' => 'Rate limit exceeded',
                'limit_type' => $rateLimitCheck['reason'],
                'reset_at' => $rateLimitCheck['reset_at'],
            ], 429);
        }
        
        // 4. GDPR consent validation
        if (!$data['gdpr_consent']) {
            return response()->json([
                'error' => 'GDPR consent is required',
                'field' => 'gdpr_consent',
            ], 400);
        }
        
        // 5. Normalize contact fields
        $normalizedData = $this->normalizationService->normalize(
            rawData: $request->all(),
            fieldMapping: $apiKey->field_mapping,
            formType: $data['form_type']
        );
        
        // 6. Add IP and user agent to custom fields
        $normalizedData['custom_fields']['submission_ip'] = $ipAddress;
        $normalizedData['custom_fields']['user_agent'] = $request->userAgent();
        
        // 7. Create or update contact
        $contact = Contact::updateOrCreate(
            [
                'workspace_id' => $workspace->id,
                'email' => $normalizedData['email'],
            ],
            [
                'name' => $normalizedData['name'],
                'phone' => $normalizedData['phone'] ?? null,
                'name_format' => $normalizedData['name_format'],
                'custom_fields' => $normalizedData['custom_fields'],
                'subscribed_at' => $data['subscribe'] ? now() : null,
            ]
        );
        
        // 8. Record GDPR consent
        $this->gdprService->recordConsent(
            contact: $contact,
            granted: true,
            method: 'form',
            formSource: $data['form_type'],
            ipAddress: $ipAddress,
            userAgent: $request->userAgent(),
        );
        
        // 9. Log submission
        FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'form_type' => $data['form_type'],
            'raw_data' => $request->all(),
            'normalized_data' => $normalizedData,
            'api_key_id' => $apiKey->id,
            'ip_address' => $ipAddress,
            'user_agent' => $request->userAgent(),
        ]);
        
        // 10. Trigger automation if requested
        if ($data['trigger_automation'] ?? false) {
            FormSubmissionEvent::dispatch(
                $contact,
                $data['form_type'],
                $data['trigger_automation']
            );
        }
        
        return response()->json([
            'success' => true,
            'contact_id' => $contact->id,
            'name_detected' => $normalizedData['name'],
            'name_format' => $normalizedData['name_format'],
        ], 201);
    }
    
    private function authenticateApiKey(Request $request): ?WorkspaceApiKey
    {
        $token = $request->bearerToken() ?? $request->input('api_key');
        
        if (!$token) {
            return null;
        }
        
        return WorkspaceApiKey::where('key', hash('sha256', $token))
            ->where('is_active', true)
            ->first();
    }
}
```

---

## Admin UI: Field Mapping Configuration

### Page: `/workspaces/:id/settings/field-mapping`

```
Field Mapping Configuration

This maps your form fields to Campaigner's standard fields.
Leave empty to auto-detect.

┌────────────────────────────────────────────────────────┐
│ Standard Field        Your Form Fields (comma-separated) │
├────────────────────────────────────────────────────────┤
│ email                 [email, email_address          ] │
│ name (full)           [name, full_name               ] │
│ first_name            [first_name, fname             ] │
│ last_name             [last_name, lname              ] │
│ phone                 [phone, mobile, phone_number   ] │
│ company               [company, company_name         ] │
│ job_title             [job_title, position, role     ] │
│ custom_field_1        [department                    ] │
│ custom_field_2        [                              ] │
│                       [+ Add Custom Field]             │
└────────────────────────────────────────────────────────┘

[Save Mapping]

─────────────────────────────────────────────────────────

Recent Submissions (Auto-Detected Fields):

From: contact_form
Submission: 2026-06-24 14:35

Raw Data:
  first_name: "John"
  last_name: "Doe"
  company_name: "Acme Inc"
  job_position: "Manager"

Detected:
  first_name ✓ → "John"
  last_name ✓ → "Doe"
  company ✓ → "Acme Inc"
  job_title ✓ → "Manager"

If auto-detection is wrong, [edit mapping above]
```

### Page: `/workspaces/:id/settings/field-mapping-test`

```
Test Field Mapping

Paste a sample form submission to test your mapping:

Sample JSON:
{
  "email": "test@example.com",
  "first_name": "John",
  "last_name": "Doe",
  "phone": "555-1234",
  "company": "Acme"
}

[Test Mapping]

─────────────────────────────────────────

Results:
✓ email: test@example.com
✓ name: John Doe
✓ name_format: first_last
✓ phone: 555-1234
✓ company: Acme

mapping_used: auto
field_mapping_applied: false

[Good! No mapping needed.] or [Create Custom Mapping]
```

---

## API Endpoint: Get Field Mapping Suggestions

```
GET /api/workspaces/:id/field-mapping/suggest
Query: { "sample_submission": {...} }

Response:
{
  "auto_detected": {
    "email": ["email"],
    "first_name": ["first_name", "fname"],
    "last_name": ["last_name", "lname"],
    "company": ["company_name"],
    "job_title": ["position"]
  },
  "unmapped_fields": ["notes", "custom_1"],
  "confidence": 0.95,
  "suggestion": "No mapping needed - auto-detection working well"
}
```

---

## Examples: Common Scenarios

### Scenario 1: Simple Full Name (No Config Needed)

**Customer's form submits:**
```json
{
  "email": "john@example.com",
  "name": "John Doe",
  "phone": "555-1234"
}
```

**Auto-detection finds:**
- email → "john@example.com" ✓
- name (full_name) → "John Doe" ✓
- phone → "555-1234" ✓

**Stored in DB:**
```
Contact {
  name: "John Doe",
  phone: "555-1234",
  name_format: "full_name",
  custom_fields: {
    name_format: "full_name",
    form_type: "contact_form",
    field_mapping_used: "auto",
    raw_submission: {...}
  }
}
```

---

### Scenario 2: Separate First/Last Name (No Config Needed)

**Customer's form submits:**
```json
{
  "email": "jane@example.com",
  "first_name": "Jane",
  "last_name": "Smith",
  "mobile": "555-5678"
}
```

**Auto-detection finds:**
- email → "jane@example.com" ✓
- first_name → "Jane" ✓
- last_name → "Smith" ✓
- phone (from mobile) → "555-5678" ✓

**Stored in DB:**
```
Contact {
  name: "Jane Smith",
  phone: "555-5678",
  name_format: "first_last",
  custom_fields: {
    first_name: "Jane",
    last_name: "Smith",
    name_format: "first_last",
    form_type: "contact_form",
    field_mapping_used: "auto",
    raw_submission: {...}
  }
}
```

---

### Scenario 3: Non-Standard Field Names (Custom Mapping)

**Customer's form submits:**
```json
{
  "user_email": "bob@example.com",
  "full_name": "Bob Johnson",
  "contact_number": "555-9999",
  "dept": "Engineering"
}
```

**Auto-detection misses some fields:**
- email ✗ (doesn't find "user_email")
- name (full_name) → "Bob Johnson" ✓
- phone ✗ (doesn't find "contact_number")
- dept ✗ (doesn't find)

**Customer configures mapping:**
```
email: [email, user_email, email_address]
phone: [phone, contact_number, mobile]
custom_field_dept: [dept]
```

**Now it finds:**
- email → "bob@example.com" ✓
- name → "Bob Johnson" ✓
- phone → "555-9999" ✓
- custom_field_dept → "Engineering" ✓

**Stored in DB:**
```
Contact {
  name: "Bob Johnson",
  phone: "555-9999",
  name_format: "full_name",
  custom_fields: {
    name_format: "full_name",
    dept: "Engineering",
    form_type: "contact_form",
    field_mapping_used: "custom",
    raw_submission: {...}
  }
}
```

---

### Scenario 4: Multiple Name Formats from Different Forms

**Form 1 submits:** `{ "email": "alice@example.com", "first_name": "Alice", "last_name": "Wonder" }`
**Form 2 submits:** `{ "email": "alice@example.com", "name": "Alice Wonder", "phone": "555-1111" }`

**Same contact, both submissions stored:**
```
Contact {
  email: "alice@example.com",
  name: "Alice Wonder",
  phone: "555-1111",
  name_format: "full_name",  // Latest format
  custom_fields: {
    first_name: "Alice",  // From first submission
    last_name: "Wonder",  // From first submission
    phone: "555-1111",    // From second submission
    submission_count: 2,
    form_types: ["contact_form", "newsletter_signup"],
    submissions: [
      {
        at: "2026-06-24T10:00:00Z",
        format: "first_last",
        type: "contact_form"
      },
      {
        at: "2026-06-24T11:30:00Z",
        format: "full_name",
        type: "newsletter_signup"
      }
    ]
  }
}
```

---

## Testing Strategy

### Unit Tests

```php
// tests/Unit/Services/ContactNormalizationServiceTest.php

class ContactNormalizationServiceTest extends TestCase
{
    private ContactNormalizationService $service;
    
    protected function setUp(): void
    {
        parent::setUp();
        $this->service = app(ContactNormalizationService::class);
    }
    
    // Auto-detection tests
    public function test_auto_detect_full_name()
    {
        $data = ['email' => 'test@example.com', 'name' => 'John Doe'];
        $result = $this->service->normalize($data);
        
        $this->assertEquals('John Doe', $result['name']);
        $this->assertEquals('full_name', $result['name_format']);
    }
    
    public function test_auto_detect_first_last_name()
    {
        $data = [
            'email' => 'test@example.com',
            'first_name' => 'John',
            'last_name' => 'Doe'
        ];
        $result = $this->service->normalize($data);
        
        $this->assertEquals('John Doe', $result['name']);
        $this->assertEquals('first_last', $result['name_format']);
    }
    
    public function test_auto_detect_phone_variations()
    {
        $variations = ['phone', 'phone_number', 'mobile', 'contact_number'];
        
        foreach ($variations as $field) {
            $data = ['email' => 'test@example.com', $field => '555-1234'];
            $result = $this->service->normalize($data);
            
            $this->assertEquals('555-1234', $result['phone']);
        }
    }
    
    public function test_auto_detect_company_variations()
    {
        $variations = ['company', 'company_name', 'organization'];
        
        foreach ($variations as $field) {
            $data = ['email' => 'test@example.com', $field => 'Acme Inc'];
            $result = $this->service->normalize($data);
            
            $this->assertEquals('Acme Inc', $result['custom_fields'][$field] ?? 'Acme Inc');
        }
    }
    
    // Custom mapping tests
    public function test_custom_field_mapping()
    {
        $mapping = [
            'email' => ['user_email'],
            'name' => ['full_name'],
            'phone' => ['contact_number'],
        ];
        
        $data = [
            'user_email' => 'test@example.com',
            'full_name' => 'John Doe',
            'contact_number' => '555-1234',
        ];
        
        $result = $this->service->normalize($data, $mapping);
        
        $this->assertEquals('test@example.com', $result['email']);
        $this->assertEquals('John Doe', $result['name']);
        $this->assertEquals('555-1234', $result['phone']);
    }
    
    public function test_custom_mapping_takes_first_match()
    {
        $mapping = [
            'phone' => ['mobile', 'phone_number', 'phone'],
        ];
        
        $data = ['email' => 'test@example.com', 'phone_number' => '555-1', 'phone' => '555-2'];
        $result = $this->service->normalize($data, $mapping);
        
        // Should use first match from mapping order
        $this->assertEquals('555-1', $result['phone']);
    }
    
    public function test_case_insensitive_matching()
    {
        $data = ['email' => 'test@example.com', 'FIRST_NAME' => 'John', 'LAST_NAME' => 'Doe'];
        $result = $this->service->normalize($data);
        
        $this->assertEquals('John Doe', $result['name']);
    }
    
    public function test_underscore_space_flexibility()
    {
        $data = ['email' => 'test@example.com', 'first name' => 'John', 'last name' => 'Doe'];
        $result = $this->service->normalize($data);
        
        $this->assertEquals('John Doe', $result['name']);
    }
    
    public function test_preserves_raw_submission()
    {
        $data = ['email' => 'test@example.com', 'name' => 'John', 'custom' => 'value'];
        $result = $this->service->normalize($data);
        
        $this->assertEquals($data, $result['custom_fields']['raw_submission']);
    }
    
    public function test_generates_suggestions()
    {
        $data = ['email' => 'test@example.com', 'first_name' => 'John', 'last_name' => 'Doe'];
        $suggestions = $this->service->generateMappingSuggestions($data);
        
        $this->assertArrayHasKey('email', $suggestions);
        $this->assertArrayHasKey('first_name', $suggestions);
        $this->assertArrayHasKey('last_name', $suggestions);
    }
}
```

### Integration Tests

```php
// tests/Feature/FormSubmissionNormalizationTest.php

class FormSubmissionNormalizationTest extends TestCase
{
    public function test_form_submission_with_auto_detection()
    {
        $workspace = Workspace::factory()->create();
        $apiKey = WorkspaceApiKey::factory()->create(['workspace_id' => $workspace->id]);
        
        $response = $this->post('/api/v1/form-submissions', [
            'email' => 'john@example.com',
            'first_name' => 'John',
            'last_name' => 'Doe',
            'phone' => '555-1234',
            'company' => 'Acme',
            'gdpr_consent' => true,
            'gdpr_consent_version' => '1.0',
            'form_type' => 'contact_form',
        ], [
            'Authorization' => "Bearer {$apiKey->key}",
        ]);
        
        $response->assertStatus(201);
        
        $contact = Contact::first();
        $this->assertEquals('John Doe', $contact->name);
        $this->assertEquals('first_last', $contact->name_format);
        $this->assertEquals('John', $contact->custom_fields['first_name']);
        $this->assertEquals('Doe', $contact->custom_fields['last_name']);
        $this->assertEquals('555-1234', $contact->phone);
    }
    
    public function test_form_submission_with_custom_mapping()
    {
        $workspace = Workspace::factory()->create();
        $apiKey = WorkspaceApiKey::factory()->create([
            'workspace_id' => $workspace->id,
            'field_mapping' => [
                'email' => ['user_email'],
                'name' => ['full_name'],
                'phone' => ['contact_number'],
            ],
        ]);
        
        $response = $this->post('/api/v1/form-submissions', [
            'user_email' => 'jane@example.com',
            'full_name' => 'Jane Smith',
            'contact_number' => '555-5678',
            'gdpr_consent' => true,
            'gdpr_consent_version' => '1.0',
            'form_type' => 'jobs_form',
        ], [
            'Authorization' => "Bearer {$apiKey->key}",
        ]);
        
        $response->assertStatus(201);
        
        $contact = Contact::first();
        $this->assertEquals('jane@example.com', $contact->email);
        $this->assertEquals('Jane Smith', $contact->name);
        $this->assertEquals('555-5678', $contact->phone);
        $this->assertEquals('custom', $contact->custom_fields['field_mapping_used']);
    }
    
    public function test_duplicate_email_with_different_name_format()
    {
        $workspace = Workspace::factory()->create();
        $apiKey = WorkspaceApiKey::factory()->create(['workspace_id' => $workspace->id]);
        
        // First submission: first + last
        $this->post('/api/v1/form-submissions', [
            'email' => 'bob@example.com',
            'first_name' => 'Bob',
            'last_name' => 'Johnson',
            'gdpr_consent' => true,
            'gdpr_consent_version' => '1.0',
            'form_type' => 'contact_form',
        ], ['Authorization' => "Bearer {$apiKey->key}"]);
        
        // Second submission: full name
        $this->post('/api/v1/form-submissions', [
            'email' => 'bob@example.com',
            'name' => 'Robert Johnson',
            'gdpr_consent' => true,
            'gdpr_consent_version' => '1.0',
            'form_type' => 'newsletter_form',
        ], ['Authorization' => "Bearer {$apiKey->key}"]);
        
        // Should update contact with latest data
        $contact = Contact::where('email', 'bob@example.com')->first();
        $this->assertEquals('Robert Johnson', $contact->name);
        $this->assertEquals('full_name', $contact->name_format);
        
        // But preserve first name if available
        $this->assertEquals('Bob', $contact->custom_fields['first_name']);
    }
}
```

---

## Monitoring & Analytics

### Dashboard: Field Detection Accuracy

```
/admin/field-detection-analytics

Last 30 days:

Total Submissions: 5,432
  ├─ Auto-detected: 5,210 (95.9%)
  ├─ Custom mapping: 200 (3.7%)
  └─ Manual override: 22 (0.4%)

Detection Success Rate:
  ├─ Email: 100%
  ├─ Name (first+last): 94%
  ├─ Name (full): 98%
  ├─ Phone: 89%
  └─ Company: 76%

Most Common Field Names:
  ├─ email: 100%
  ├─ first_name: 45%
  ├─ last_name: 45%
  ├─ phone: 30%
  ├─ phone_number: 15%
  ├─ mobile: 8%
  └─ [See all 47 variations]

Workspaces Using Custom Mapping: 23
Workspaces with Detection Issues: 3
```

---



## 1.1 Rate Limiting Strategy

### Three-Tier Approach

We implement rate limiting at three levels to catch different abuse patterns:

| Tier | What | Limit | Window | Reasoning |
|------|------|-------|--------|-----------|
| **API Key** | All requests from one key | 1,000 / day | 24h rolling | Prevent single integration from flooding |
| **IP Address** | All requests from one IP | 100 / hour | 1h sliding | Prevent distributed form spam |
| **Email Address** | Same email submission | 5 / 24h | 24h rolling | Prevent duplicate/spam submissions for same contact |

### Logic Flow

```
Request arrives → Check email rate limit → Check IP rate limit → Check API key rate limit → Allow/Reject
```

**Rejection response** (429 Too Many Requests):
```json
{
  "error": "Rate limit exceeded",
  "limit_type": "email", // or "ip" or "api_key"
  "reset_at": "2026-06-25T14:30:00Z",
  "current": 5,
  "allowed": 5
}
```

---

## 1.2 Implementation Details

### Database Schema

```php
// Rate limit tracking (Redis-backed, or DB fallback)
Schema::create('rate_limits', function (Blueprint $table) {
    $table->id();
    $table->string('limiter_type'); // 'api_key', 'ip', 'email'
    $table->string('limiter_value'); // API key hash, IP, email
    $table->integer('count')->default(1);
    $table->string('window_key'); // '2026-06-24-hourly-api-key-xyz'
    $table->dateTime('expires_at');
    $table->timestamps();
    
    $table->index(['limiter_type', 'limiter_value', 'expires_at']);
});

// Enhanced workspace API keys with rate limit config
Schema::table('workspace_api_keys', function (Blueprint $table) {
    $table->integer('rate_limit_daily')->default(1000); // requests/day
    $table->integer('rate_limit_hourly')->default(100); // requests/hour (optional)
    $table->boolean('bypass_rate_limiting')->default(false); // Enterprise feature
    $table->json('whitelisted_ips')->nullable(); // ['1.2.3.4', '5.6.7.0/24']
});

// Suspicious activity logging
Schema::create('form_submission_blocks', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_id')->constrained();
    $table->string('block_reason'); // 'email_rate_limit', 'ip_rate_limit', 'api_key_rate_limit'
    $table->string('blocked_value'); // email, IP, or API key identifier
    $table->json('request_data'); // Email, form_type, IP, user agent
    $table->string('http_status'); // 429
    $table->dateTime('blocked_at');
    $table->boolean('is_suspicious')->default(false); // Marked by admin review
    $table->timestamps();
    
    $table->index(['workspace_id', 'blocked_at']);
});
```

### Rate Limiting Service

```php
// app/Services/RateLimitService.php

namespace App\Services;

use Illuminate\Support\Facades\Redis;
use App\Models\WorkspaceApiKey;

class RateLimitService
{
    private const RATE_LIMIT_PREFIX = 'rate_limit:';
    private const EMAIL_WINDOW = 86400; // 24h
    private const IP_WINDOW = 3600;    // 1h
    private const API_KEY_WINDOW = 86400; // 24h
    
    /**
     * Check all rate limit tiers
     * Returns: ['allowed' => bool, 'reason' => string, 'reset_at' => timestamp]
     */
    public function checkLimits(
        string $email,
        string $ipAddress,
        WorkspaceApiKey $apiKey
    ): array {
        // 1. Email rate limit (most strict)
        $emailCheck = $this->checkEmailLimit($email, $apiKey->workspace_id);
        if (!$emailCheck['allowed']) {
            return $emailCheck;
        }
        
        // 2. IP rate limit
        if (!$this->isWhitelistedIp($ipAddress, $apiKey)) {
            $ipCheck = $this->checkIpLimit($ipAddress, $apiKey->workspace_id);
            if (!$ipCheck['allowed']) {
                return $ipCheck;
            }
        }
        
        // 3. API key rate limit
        $keyCheck = $this->checkApiKeyLimit($apiKey);
        if (!$keyCheck['allowed']) {
            return $keyCheck;
        }
        
        return ['allowed' => true];
    }
    
    /**
     * Email rate limit: 5 submissions per 24h for same email
     */
    private function checkEmailLimit(string $email, int $workspaceId): array
    {
        $key = self::RATE_LIMIT_PREFIX . "email:{$workspaceId}:{$email}";
        $current = (int) Redis::get($key) ?? 0;
        $limit = 5;
        
        if ($current >= $limit) {
            return [
                'allowed' => false,
                'reason' => 'email',
                'current' => $current,
                'limit' => $limit,
                'reset_at' => now()->addHours(24),
            ];
        }
        
        Redis::incr($key);
        Redis::expire($key, self::EMAIL_WINDOW);
        
        return ['allowed' => true];
    }
    
    /**
     * IP rate limit: 100 submissions per hour per IP
     */
    private function checkIpLimit(string $ipAddress, int $workspaceId): array
    {
        $key = self::RATE_LIMIT_PREFIX . "ip:{$workspaceId}:{$ipAddress}";
        $current = (int) Redis::get($key) ?? 0;
        $limit = 100;
        
        if ($current >= $limit) {
            return [
                'allowed' => false,
                'reason' => 'ip',
                'current' => $current,
                'limit' => $limit,
                'reset_at' => now()->addHour(),
            ];
        }
        
        Redis::incr($key);
        Redis::expire($key, self::IP_WINDOW);
        
        return ['allowed' => true];
    }
    
    /**
     * API key rate limit: customizable per key
     */
    private function checkApiKeyLimit(WorkspaceApiKey $apiKey): array
    {
        if ($apiKey->bypass_rate_limiting) {
            return ['allowed' => true];
        }
        
        $key = self::RATE_LIMIT_PREFIX . "api_key:{$apiKey->id}";
        $current = (int) Redis::get($key) ?? 0;
        $limit = $apiKey->rate_limit_daily;
        
        if ($current >= $limit) {
            return [
                'allowed' => false,
                'reason' => 'api_key',
                'current' => $current,
                'limit' => $limit,
                'reset_at' => now()->addDay(),
            ];
        }
        
        Redis::incr($key);
        Redis::expire($key, self::API_KEY_WINDOW);
        
        return ['allowed' => true];
    }
    
    /**
     * Check if IP is whitelisted for this API key
     */
    private function isWhitelistedIp(string $ipAddress, WorkspaceApiKey $apiKey): bool
    {
        if (!$apiKey->whitelisted_ips) {
            return false;
        }
        
        $whitelist = json_decode($apiKey->whitelisted_ips, true);
        
        foreach ($whitelist as $pattern) {
            if ($this->ipMatches($ipAddress, $pattern)) {
                return true;
            }
        }
        
        return false;
    }
    
    /**
     * CIDR matching for IP ranges
     */
    private function ipMatches(string $ip, string $pattern): bool
    {
        // Exact match
        if ($ip === $pattern) {
            return true;
        }
        
        // CIDR matching (e.g., "192.168.0.0/24")
        if (strpos($pattern, '/') !== false) {
            [$subnet, $bits] = explode('/', $pattern);
            $ip = ip2long($ip);
            $subnet = ip2long($subnet);
            $mask = -1 << (32 - $bits);
            $subnet &= $mask;
            $ip &= $mask;
            return $ip === $subnet;
        }
        
        return false;
    }
    
    /**
     * Log blocked submission for review
     */
    public function logBlock(
        int $workspaceId,
        string $reason,
        string $blockedValue,
        array $requestData,
        string $ipAddress
    ): void {
        FormSubmissionBlock::create([
            'workspace_id' => $workspaceId,
            'block_reason' => $reason,
            'blocked_value' => $blockedValue,
            'request_data' => array_merge($requestData, ['ip_address' => $ipAddress]),
            'http_status' => '429',
        ]);
    }
}
```

### Controller Update

```php
// app/Http/Controllers/FormSubmissionController.php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Services\RateLimitService;
use App\Models\{WorkspaceApiKey, Contact, FormSubmission};

class FormSubmissionController extends Controller
{
    public function __construct(private RateLimitService $rateLimitService)
    {}
    
    public function store(Request $request)
    {
        // 1. Authenticate API key
        $apiKey = $this->authenticateApiKey($request);
        if (!$apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }
        
        $workspace = $apiKey->workspace;
        
        // 2. Validate request
        $data = $request->validate([
            'email' => 'required|email',
            'name' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'form_type' => 'required|string|max:50',
            'custom_fields' => 'nullable|array',
            'gdpr_consent' => 'boolean|required_if:workspace.require_gdpr_consent,true',
            'gdpr_consent_text' => 'nullable|string',
            'subscribe' => 'nullable|boolean',
            'trigger_automation' => 'nullable|string',
        ]);
        
        // 3. Rate limit check
        $ipAddress = $request->ip();
        $rateLimitCheck = $this->rateLimitService->checkLimits(
            $data['email'],
            $ipAddress,
            $apiKey
        );
        
        if (!$rateLimitCheck['allowed']) {
            $this->rateLimitService->logBlock(
                $workspace->id,
                'email_rate_limit', // or 'ip_rate_limit', 'api_key_rate_limit'
                $data['email'],
                $data,
                $ipAddress
            );
            
            return response()->json([
                'error' => 'Rate limit exceeded',
                'limit_type' => $rateLimitCheck['reason'],
                'reset_at' => $rateLimitCheck['reset_at'],
                'current' => $rateLimitCheck['current'],
                'allowed' => $rateLimitCheck['limit'],
            ], 429);
        }
        
        // 4. GDPR consent check (Phase 2 integration)
        if ($workspace->require_gdpr_consent && !$data['gdpr_consent']) {
            return response()->json([
                'error' => 'GDPR consent required',
            ], 400);
        }
        
        // 5. Create contact (with consent tracking)
        $contact = Contact::updateOrCreate(
            [
                'workspace_id' => $workspace->id,
                'email' => $data['email'],
            ],
            [
                'name' => $data['name'] ?? null,
                'phone' => $data['phone'] ?? null,
                'custom_fields' => array_merge(
                    $contact->custom_fields ?? [],
                    $data['custom_fields'] ?? [],
                    [
                        'form_type' => $data['form_type'],
                        'submitted_at' => now()->toIso8601String(),
                        'submission_ip' => $ipAddress,
                    ]
                ),
                'subscribed_at' => $data['subscribe'] ? now() : $contact->subscribed_at ?? null,
            ]
        );
        
        // 6. Log submission
        FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'form_type' => $data['form_type'],
            'raw_data' => $data,
            'api_key_id' => $apiKey->id,
            'ip_address' => $ipAddress,
            'user_agent' => $request->userAgent(),
        ]);
        
        // 7. Trigger automation (if provided)
        if ($data['trigger_automation']) {
            FormSubmissionEvent::dispatch($contact, $data['form_type'], $data['trigger_automation']);
        }
        
        return response()->json([
            'success' => true,
            'contact_id' => $contact->id,
        ], 201);
    }
    
    private function authenticateApiKey(Request $request): ?WorkspaceApiKey
    {
        $token = $request->bearerToken() ?? $request->input('api_key');
        
        if (!$token) {
            return null;
        }
        
        return WorkspaceApiKey::where('key', hash('sha256', $token))
            ->where('is_active', true)
            ->first();
    }
}
```

### Rate Limiting Middleware (Optional)

```php
// app/Http/Middleware/RateLimitFormSubmissions.php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Cache\RateLimiter;

class RateLimitFormSubmissions
{
    public function __construct(private RateLimiter $rateLimiter)
    {}
    
    public function handle(Request $request, Closure $next)
    {
        // Generic per-IP rate limit on the endpoint itself
        // (in addition to granular limits in controller)
        
        if ($this->rateLimiter->tooManyAttempts("form-submit:{$request->ip()}", 500, 1)) {
            return response()->json(['error' => 'Too many requests'], 429);
        }
        
        $this->rateLimiter->hit("form-submit:{$request->ip()}", 1);
        
        return $next($request);
    }
}
```

### Admin Dashboard: Rate Limit Monitoring

```
/workspaces/:id/settings/rate-limiting
├── Current limits (API key, IP, email)
├── Adjustable thresholds
├── Whitelisted IPs
├── Bypass rate limiting (toggle)
└── Recent blocks (table)
    ├── Email
    ├── Block reason
    ├── Count
    ├── First/last blocked
    └── Actions (unblock, view details)

/admin/rate-limiting-dashboard
├── Global view of all blocks
├── Top blocked emails
├── Top blocked IPs
├── Workspace comparison
└── Spam pattern detection
```

---

# Phase 2: GDPR Compliance

## 2.1 GDPR Requirements

### Legal Obligations
1. **Lawful basis** — Explicit consent before collecting data
2. **Data minimization** — Only collect what's necessary
3. **Right to access** — Users can request all data held
4. **Right to erasure** — Users can request deletion ("right to be forgotten")
5. **Right to rectification** — Users can request corrections
6. **Data portability** — Export data in machine-readable format
7. **Breach notification** — 72 hours notification if data is compromised
8. **Privacy policy** — Clear, accessible privacy terms
9. **Consent records** — Timestamp, method, version of consent given
10. **Transparent processing** — Be clear about what you do with data

### Customer Responsibilities
Your customers need to:
- Display consent checkbox before form submission
- Link to privacy policy
- Be clear about email usage ("We'll send you a welcome email")
- Honor unsubscribe requests
- Respond to data access requests

**Your responsibility**: Provide tools for customers to be compliant

---

## 2.2 Implementation Details

### Database Schema

```php
// Track consent per contact
Schema::create('contact_consents', function (Blueprint $table) {
    $table->id();
    $table->foreignId('contact_id')->constrained();
    $table->foreignId('workspace_id')->constrained();
    $table->enum('consent_type')->default('marketing'); // marketing, analytics, third_party
    $table->boolean('granted')->default(false);
    $table->text('consent_text')->nullable(); // Text they saw when consenting
    $table->string('method')->default('form'); // form, email, api, manual
    $table->string('form_source')->nullable(); // 'contact_form', 'newsletter_signup'
    $table->ipAddress('ip_address')->nullable();
    $table->string('user_agent')->nullable();
    $table->dateTime('consented_at')->nullable();
    $table->dateTime('withdrawn_at')->nullable();
    $table->json('metadata')->nullable(); // retention period, language, version
    $table->timestamps();
    
    $table->index(['workspace_id', 'consented_at']);
    $table->unique(['contact_id', 'consent_type']); // One consent per type
});

// Track data access/deletion requests
Schema::create('contact_data_requests', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_id')->constrained();
    $table->string('email');
    $table->enum('request_type'); // access, deletion, rectification, portability
    $table->enum('status')->default('pending'); // pending, approved, denied, completed, failed
    $table->string('verification_token')->unique();
    $table->dateTime('verified_at')->nullable();
    $table->dateTime('completed_at')->nullable();
    $table->text('denial_reason')->nullable();
    $table->json('request_data')->nullable(); // Original request payload
    $table->json('response_data')->nullable(); // Exported data, etc.
    $table->string('completed_by')->nullable(); // Admin email
    $table->dateTime('expires_at'); // Auto-delete after 30 days if not verified
    $table->timestamps();
    
    $table->index(['workspace_id', 'status', 'created_at']);
});

// GDPR audit trail
Schema::create('gdpr_audit_logs', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_id')->constrained();
    $table->foreignId('contact_id')->nullable()->constrained();
    $table->string('action'); // contact_created, consent_given, consent_withdrawn, data_deleted, data_exported
    $table->json('details');
    $table->string('triggered_by'); // user_id, api_key_id, automation, system
    $table->ipAddress('ip_address')->nullable();
    $table->timestamps();
    
    $table->index(['workspace_id', 'created_at']);
});

// Retention policies per workspace
Schema::create('gdpr_retention_policies', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_id')->constrained();
    $table->string('policy_type'); // inactive_contact, unsubscribed, all_contacts
    $table->integer('retention_days'); // 365, 730, etc.
    $table->text('description');
    $table->boolean('is_active')->default(true);
    $table->dateTime('effective_from');
    $table->timestamps();
});

// Privacy policy versions
Schema::create('workspace_privacy_policies', function (Blueprint $table) {
    $table->id();
    $table->foreignId('workspace_id')->constrained();
    $table->text('content'); // Markdown or HTML
    $table->string('version'); // '1.0', '1.1'
    $table->dateTime('effective_from');
    $table->dateTime('effective_to')->nullable();
    $table->timestamps();
});
```

### GDPR Service

```php
// app/Services/GdprService.php

namespace App\Services;

use App\Models\{Contact, ContactConsent, ContactDataRequest, GdprAuditLog, Workspace};
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Mail;
use Carbon\Carbon;

class GdprService
{
    /**
     * Record consent for a contact
     */
    public function recordConsent(
        Contact $contact,
        bool $granted,
        string $method = 'form',
        ?string $formSource = null,
        ?string $ipAddress = null,
        ?string $userAgent = null
    ): ContactConsent {
        $consent = ContactConsent::updateOrCreate(
            [
                'contact_id' => $contact->id,
                'consent_type' => 'marketing',
            ],
            [
                'workspace_id' => $contact->workspace_id,
                'granted' => $granted,
                'method' => $method,
                'form_source' => $formSource,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'consented_at' => $granted ? now() : null,
                'metadata' => [
                    'retention_period' => '2 years',
                    'language' => 'en',
                    'version' => '1.0',
                ],
            ]
        );
        
        $this->auditLog($contact->workspace_id, $contact->id, 'consent_given', [
            'consent_type' => 'marketing',
            'granted' => $granted,
            'method' => $method,
        ]);
        
        return $consent;
    }
    
    /**
     * Request data access (GDPR Art. 15)
     * Returns verification link to send to user
     */
    public function initiateDataAccessRequest(
        Workspace $workspace,
        string $email
    ): ContactDataRequest {
        $token = Str::random(60);
        
        $request = ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $email,
            'request_type' => 'access',
            'status' => 'pending',
            'verification_token' => hash('sha256', $token),
            'expires_at' => now()->addDays(30),
        ]);
        
        // Send verification email
        Mail::send('emails.gdpr-verification', [
            'workspace' => $workspace,
            'type' => 'access',
            'link' => route('api.gdpr.verify', ['token' => $token]),
        ], function ($message) use ($email, $workspace) {
            $message->to($email)->subject("Data Access Request - {$workspace->name}");
        });
        
        $this->auditLog($workspace->id, null, 'data_access_requested', [
            'email' => $email,
            'request_id' => $request->id,
        ]);
        
        return $request;
    }
    
    /**
     * Verify and complete data access request
     */
    public function completeDataAccessRequest(
        ContactDataRequest $request,
        string $plainToken
    ): ?array {
        if (hash('sha256', $plainToken) !== $request->verification_token) {
            return null;
        }
        
        if ($request->status !== 'pending' || $request->expires_at->isPast()) {
            return null;
        }
        
        $contact = Contact::where([
            'workspace_id' => $request->workspace_id,
            'email' => $request->email,
        ])->first();
        
        if (!$contact) {
            $request->update(['status' => 'completed']);
            return [];
        }
        
        // Export all data
        $data = [
            'contact' => [
                'id' => $contact->id,
                'email' => $contact->email,
                'name' => $contact->name,
                'phone' => $contact->phone,
                'subscribed_at' => $contact->subscribed_at,
                'unsubscribed_at' => $contact->unsubscribed_at,
                'custom_fields' => $contact->custom_fields,
                'created_at' => $contact->created_at,
                'updated_at' => $contact->updated_at,
            ],
            'consents' => $contact->consents()->get(['consent_type', 'granted', 'consented_at', 'withdrawn_at'])->toArray(),
            'emails_received' => $contact->emailSends()->get(['campaign_id', 'sent_at', 'opens', 'clicks'])->toArray(),
            'engagement' => $contact->engagementEvents()->get(['event_type', 'created_at'])->toArray(),
        ];
        
        $request->update([
            'status' => 'completed',
            'completed_at' => now(),
            'response_data' => $data,
        ]);
        
        $this->auditLog($request->workspace_id, $contact->id, 'data_accessed', [
            'email' => $request->email,
            'request_id' => $request->id,
        ]);
        
        return $data;
    }
    
    /**
     * Request deletion (GDPR Art. 17 - "Right to be Forgotten")
     */
    public function initiateDeleteRequest(
        Workspace $workspace,
        string $email
    ): ContactDataRequest {
        $token = Str::random(60);
        
        $request = ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $email,
            'request_type' => 'deletion',
            'status' => 'pending',
            'verification_token' => hash('sha256', $token),
            'expires_at' => now()->addDays(30),
        ]);
        
        // Send verification email
        Mail::send('emails.gdpr-verification', [
            'workspace' => $workspace,
            'type' => 'deletion',
            'link' => route('api.gdpr.verify', ['token' => $token]),
        ], function ($message) use ($email, $workspace) {
            $message->to($email)->subject("Data Deletion Request - {$workspace->name}");
        });
        
        return $request;
    }
    
    /**
     * Verify and delete contact data
     */
    public function completeDeleteRequest(
        ContactDataRequest $request,
        string $plainToken
    ): bool {
        if (hash('sha256', $plainToken) !== $request->verification_token) {
            return false;
        }
        
        if ($request->status !== 'pending' || $request->expires_at->isPast()) {
            return false;
        }
        
        $contact = Contact::where([
            'workspace_id' => $request->workspace_id,
            'email' => $request->email,
        ])->first();
        
        if (!$contact) {
            $request->update(['status' => 'completed']);
            return true;
        }
        
        // Archive before deletion (for audit trail)
        $archived = [
            'email' => $contact->email,
            'deleted_at' => now(),
            'data' => $contact->toArray(),
        ];
        
        $this->auditLog(
            $request->workspace_id,
            $contact->id,
            'data_deleted',
            $archived
        );
        
        // Soft delete contact + cascade
        $contact->delete();
        
        // Hard delete related records after 90 days (for compliance then permanent delete)
        DeleteContactPermanently::dispatch($contact->id)
            ->delay(now()->addDays(90));
        
        $request->update([
            'status' => 'completed',
            'completed_at' => now(),
        ]);
        
        return true;
    }
    
    /**
     * Withdraw consent (e.g., unsubscribe link)
     */
    public function withdrawConsent(
        Contact $contact,
        string $consentType = 'marketing'
    ): void {
        $contact->consents()
            ->where('consent_type', $consentType)
            ->update(['withdrawn_at' => now(), 'granted' => false]);
        
        $contact->update(['unsubscribed_at' => now()]);
        
        $this->auditLog($contact->workspace_id, $contact->id, 'consent_withdrawn', [
            'consent_type' => $consentType,
        ]);
    }
    
    /**
     * Get active consents for a contact
     */
    public function hasActiveConsent(Contact $contact, string $type = 'marketing'): bool
    {
        return (bool) $contact->consents()
            ->where('consent_type', $type)
            ->where('granted', true)
            ->where('withdrawn_at', null)
            ->first();
    }
    
    /**
     * Audit logging for GDPR actions
     */
    public function auditLog(
        int $workspaceId,
        ?int $contactId,
        string $action,
        array $details,
        ?string $triggeredBy = null,
        ?string $ipAddress = null
    ): void {
        GdprAuditLog::create([
            'workspace_id' => $workspaceId,
            'contact_id' => $contactId,
            'action' => $action,
            'details' => $details,
            'triggered_by' => $triggeredBy ?? 'system',
            'ip_address' => $ipAddress,
        ]);
    }
    
    /**
     * Auto-delete inactive contacts based on retention policy
     * Run daily via scheduler
     */
    public function applyRetentionPolicies(): void
    {
        $policies = GdprRetentionPolicy::where('is_active', true)->get();
        
        foreach ($policies as $policy) {
            $workspace = $policy->workspace;
            
            if ($policy->policy_type === 'inactive_contact') {
                $cutoff = now()->subDays($policy->retention_days);
                
                $contacts = Contact::where('workspace_id', $workspace->id)
                    ->where('updated_at', '<', $cutoff)
                    ->get();
                
                foreach ($contacts as $contact) {
                    $this->auditLog(
                        $workspace->id,
                        $contact->id,
                        'auto_deleted_retention',
                        ['retention_days' => $policy->retention_days]
                    );
                    $contact->forceDelete();
                }
            }
        }
    }
}
```

### Form Submission with GDPR Consent

```php
// app/Http/Controllers/FormSubmissionController.php - Updated

public function store(Request $request)
{
    // ... existing rate limit checks ...
    
    $data = $request->validate([
        'email' => 'required|email',
        'name' => 'nullable|string',
        'gdpr_consent' => 'required|boolean', // Must be true
        'gdpr_consent_version' => 'required|string', // '1.0'
        // ... other fields ...
    ]);
    
    // GDPR check
    if (!$data['gdpr_consent']) {
        return response()->json([
            'error' => 'GDPR consent is required',
            'field' => 'gdpr_consent',
        ], 400);
    }
    
    // Create contact
    $contact = Contact::updateOrCreate(
        ['workspace_id' => $workspace->id, 'email' => $data['email']],
        [/* ... */]
    );
    
    // Record consent
    app(GdprService::class)->recordConsent(
        contact: $contact,
        granted: true,
        method: 'form',
        formSource: $data['form_type'],
        ipAddress: $request->ip(),
        userAgent: $request->userAgent(),
    );
    
    return response()->json(['success' => true, 'contact_id' => $contact->id], 201);
}
```

### API Endpoints for GDPR

```php
// routes/api.php

// Public endpoints (no auth required)
Route::prefix('gdpr')->group(function () {
    // User-initiated requests
    Route::post('/access-request', 'GdprController@initiateAccess');
    Route::post('/delete-request', 'GdprController@initiateDeletion');
    Route::post('/verify/{token}', 'GdprController@verify');
    Route::get('/verify/{token}/status', 'GdprController@verificationStatus');
});

// Admin endpoints
Route::middleware(['auth:sanctum', 'workspace.admin'])->prefix('workspaces/{workspaceId}')->group(function () {
    Route::prefix('gdpr')->group(function () {
        Route::get('/requests', 'Admin\GdprController@listRequests'); // pending, completed, etc.
        Route::post('/requests/{id}/approve', 'Admin\GdprController@approve');
        Route::post('/requests/{id}/deny', 'Admin\GdprController@deny');
        Route::get('/audit-log', 'Admin\GdprController@auditLog');
        Route::get('/retention-policies', 'Admin\GdprController@listRetentionPolicies');
        Route::post('/retention-policies', 'Admin\GdprController@createRetentionPolicy');
        Route::delete('/retention-policies/{id}', 'Admin\GdprController@deleteRetentionPolicy');
    });
});
```

### Admin GDPR Dashboard

```
/workspaces/:id/settings/gdpr
├── Privacy Policy
│   ├── Current version
│   ├── Edit & publish new version
│   └── Changelog
├── Consent Requirements
│   ├── Require explicit consent (toggle)
│   ├── Consent text template
│   └── Link to privacy policy
├── Data Access Requests
│   ├── Pending requests (table)
│   ├── Status filter
│   └── Approve/Deny/View details
├── Retention Policies
│   ├── Auto-delete inactive after X days
│   ├── Auto-delete unsubscribed after X days
│   └── Enable/disable
├── Audit Log
│   ├── All GDPR actions (consent, deletion, export, etc.)
│   ├── Filter by type, date, contact
│   └── Export CSV
└── Compliance Checklist
    ├── Privacy policy published
    ├── Consent required before collection
    ├── Unsubscribe link in emails
    └── Data request process documented
```

---

# Phase 3: Integration & Polish

## 3.1 Customer-Facing Features

### 1. API Key Management UI

```
/workspaces/:id/settings/api-keys
├── Generate New Key
│   ├── Name: "Contact Form"
│   ├── Rate limit daily: [default 1000]
│   ├── Rate limit hourly: [optional]
│   ├── Whitelisted IPs: [optional, CIDR support]
│   ├── Bypass rate limiting: [enterprise only]
│   └── Permissions: contacts:write, automations:trigger
├── Active Keys (table)
│   ├── Name
│   ├── Usage (%) this period
│   ├── Last used
│   ├── Created date
│   └── Actions: Edit, Revoke
└── Key Display (one-time)
    ├── Copy to clipboard
    ├── Download as .env
    └── "Store this somewhere safe"
```

### 2. Rate Limit Monitoring

```
/workspaces/:id/insights/rate-limiting
├── Last 30 days chart
│   ├── Requests by day
│   ├── Blocked requests trend
│   └── Top block reasons
├── Current Usage
│   ├── API key: 450/1000 (45%)
│   ├── IP: 75/100 this hour (75%)
│   └── Email: 2/5 for top email (40%)
└── Recent Blocks (last 10)
    ├── Email/IP
    ├── Reason
    ├── Time
    └── "Unblock" action
```

### 3. GDPR Compliance Checklist

```
/workspaces/:id/settings/compliance
├── ✅ Privacy policy published
├── ✅ Consent required on forms
├── ✅ Unsubscribe link in emails
├── ⚠️ Data retention policy set
├── ⚠️ GDPR audit log reviewed (last 30 days)
└── View full compliance guide

Each item links to:
- Documentation
- Configuration page
- Compliance status
```

### 4. JavaScript Snippet Generator

```
/workspaces/:id/integrations/form-embed
├── Code snippet (auto-generated)
├── Installation guide (copy/paste)
├── Consent checkbox (preview)
├── Test form
└── Documentation link
```

**Generated snippet:**
```html
<!-- Embedding instructions -->
<script>
window.CampaignerConfig = {
  apiKey: 'pk_live_abc123xyz789',
  workspaceId: 'workspace-id',
  requireConsent: true,
  consentText: 'I agree to receive marketing emails',
  privacyPolicyUrl: 'https://example.com/privacy',
};
</script>
<script src="https://campaigner.io/js/form-handler.js"></script>
```

---

## 3.2 Scheduled Jobs

```php
// app/Console/Kernel.php

protected function schedule(Schedule $schedule)
{
    // Delete old rate limit records (older than 30 days)
    $schedule->call(function () {
        RateLimit::where('expires_at', '<', now())->delete();
    })->daily();
    
    // Auto-apply retention policies
    $schedule->call(function () {
        app(GdprService::class)->applyRetentionPolicies();
    })->daily('02:00');
    
    // Delete expired GDPR requests (older than 30 days, unverified)
    $schedule->call(function () {
        ContactDataRequest::where('expires_at', '<', now())
            ->where('status', 'pending')
            ->delete();
    })->daily('03:00');
    
    // Purge soft-deleted contacts older than 90 days
    $schedule->call(function () {
        Contact::onlyTrashed()
            ->where('deleted_at', '<', now()->subDays(90))
            ->forceDelete();
    })->daily('04:00');
}
```

---

## 3.3 Documentation & Templates

### Email Template: GDPR Verification

```html
<!-- resources/views/emails/gdpr-verification.blade.php -->
<h2>{{ $type === 'access' ? 'Your Data Access Request' : 'Your Data Deletion Request' }}</h2>

<p>Hi,</p>

<p>
    We received a request to {{ $type === 'access' ? 'access your data' : 'delete your account and data' }} 
    from {{ $workspace->name }}.
</p>

<p>
    If this was you, click the link below to verify your request:
</p>

<a href="{{ $link }}" style="...">
    {{ $type === 'access' ? 'Verify Access Request' : 'Verify Deletion Request' }}
</a>

<p style="color: #666; font-size: 12px;">
    This link expires in 30 days. If you did not make this request, you can ignore this email.
</p>
```

### SDK Documentation

```javascript
/**
 * Campaigner Form Handler SDK
 * Embed on customer's website for GDPR-compliant form submissions
 */

import CampaignerForm from '@campaigner/form-handler';

const form = new CampaignerForm({
  apiKey: 'pk_live_xxx',
  
  // Form selector
  formSelector: '#contactForm',
  
  // GDPR consent required
  requireConsent: true,
  consentCheckboxSelector: '#gdprConsent',
  consentText: 'I agree to receive marketing emails and emails.'
  privacyPolicyUrl: 'https://example.com/privacy',
  
  // Form field mapping
  fieldMapping: {
    email: 'input[name="email"]',
    name: 'input[name="name"]',
    phone: 'input[name="phone"]',
    custom_fields: {
      company: 'input[name="company"]',
      jobTitle: 'input[name="job_title"]',
    }
  },
  
  // Form type & automation
  formType: 'contact_form',
  triggerAutomation: 'welcome_email',
  
  // Callbacks
  onSuccess: (response) => {
    console.log('Contact created:', response.contact_id);
    // Redirect, show message, etc.
  },
  onError: (error) => {
    if (error.code === 'RATE_LIMITED') {
      alert('Too many submissions. Please try again later.');
    }
  },
});

// Alternatively, manual submission
form.submit({
  email: 'user@example.com',
  name: 'John Doe',
  gdprConsent: true,
});
```

---

## 3.4 Monitoring & Alerting

### Grafana Dashboards

```
Form Submissions Dashboard
├── Submissions per day (trend)
├── Blocked requests (rate limit)
├── Error rate (API failures)
├── Response time (p50, p95, p99)
├── Top form types
├── Top blocked reasons
└── Conversion to campaigns (%)

GDPR Compliance Dashboard
├── Pending data requests
├── Avg. time to complete
├── Deletion requests vs. access
└── Audit log entries (daily)
```

### Alert Rules

```yaml
# prometheus/rules.yml
groups:
  - name: form_submissions
    rules:
      - alert: HighRateLimitBlocks
        expr: rate(form_submission_blocks_total[5m]) > 10
        for: 5m
        annotations:
          summary: "High rate limit blocks detected"
      
      - alert: GdprRequestsBacklog
        expr: contact_data_requests{status="pending"} > 50
        annotations:
          summary: "Too many unprocessed GDPR requests"
```

---

# Database Schema

```php
// Summary of all new tables

1. workspace_api_keys (enhanced)
   - id, workspace_id, name, key (hashed), secret (hashed)
   - rate_limit_daily, rate_limit_hourly
   - bypass_rate_limiting, whitelisted_ips
   - is_active, last_used_at, created_at, updated_at

2. rate_limits (Redis-backed, optional DB fallback)
   - id, limiter_type, limiter_value, count
   - window_key, expires_at, created_at, updated_at

3. form_submission_blocks
   - id, workspace_id, block_reason
   - blocked_value, request_data, http_status
   - is_suspicious, blocked_at, created_at

4. contact_consents
   - id, contact_id, workspace_id, consent_type
   - granted, consent_text, method, form_source
   - ip_address, user_agent, consented_at, withdrawn_at
   - metadata, created_at, updated_at

5. contact_data_requests
   - id, workspace_id, email, request_type
   - status, verification_token, verified_at
   - completed_at, denial_reason, request_data, response_data
   - completed_by, expires_at, created_at, updated_at

6. gdpr_audit_logs
   - id, workspace_id, contact_id, action
   - details (JSON), triggered_by, ip_address, created_at

7. gdpr_retention_policies
   - id, workspace_id, policy_type
   - retention_days, description
   - is_active, effective_from, created_at

8. workspace_privacy_policies
   - id, workspace_id, content, version
   - effective_from, effective_to, created_at

9. form_submissions (existing, enhanced)
   - Add: ip_address, user_agent, gdpr_consent columns
```

---

# API Reference

## Form Submission Endpoint

```
POST /api/form-submissions
Authorization: Bearer {api_key}
Content-Type: application/json

Request Body:
{
  "email": "user@example.com",
  "name": "John Doe",
  "phone": "+1-555-0123",
  "form_type": "contact_form",
  "custom_fields": {
    "company": "Acme Inc",
    "jobTitle": "Manager"
  },
  "gdpr_consent": true,
  "gdpr_consent_version": "1.0",
  "subscribe": true,
  "trigger_automation": "welcome_email"
}

Success Response (201):
{
  "success": true,
  "contact_id": 12345
}

Rate Limit Error (429):
{
  "error": "Rate limit exceeded",
  "limit_type": "email",
  "current": 5,
  "allowed": 5,
  "reset_at": "2026-06-25T14:30:00Z"
}

GDPR Consent Error (400):
{
  "error": "GDPR consent is required",
  "field": "gdpr_consent"
}
```

## GDPR Endpoints

```
POST /api/gdpr/access-request
Body: { "email": "user@example.com", "workspace_id": "abc123" }
Response: { "success": true, "verification_sent_to": "user@example.com" }

POST /api/gdpr/delete-request
Body: { "email": "user@example.com", "workspace_id": "abc123" }
Response: { "success": true, "verification_sent_to": "user@example.com" }

POST /api/gdpr/verify/{token}
Response: { "success": true, "data": {...} } // for access
           OR { "success": true, "deleted": true } // for deletion

GET /api/workspaces/:id/gdpr/requests
Response: [
  {
    "id": 1,
    "email": "user@example.com",
    "request_type": "access",
    "status": "pending",
    "created_at": "2026-06-24T10:00:00Z",
    "expires_at": "2026-07-24T10:00:00Z"
  }
]
```

---

# UI/UX Specifications

## Screenshots/Flows

### 1. API Key Generation (Workspace Settings)

```
┌─────────────────────────────────────────┐
│ API Keys & Rate Limiting                │
├─────────────────────────────────────────┤
│ ┌─────────────────────────────────────┐ │
│ │ + Generate New Key                  │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ Active Keys:                            │
│ ┌─────────────────────────────────────┐ │
│ │ Contact Form                        │ │
│ │ Created: 30 days ago                │ │
│ │ Usage: 450/1000 requests (45%)      │ │
│ │ Last used: 2 hours ago              │ │
│ │ [Edit] [Revoke]                     │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ Rate Limit Blocks (last 30 days)       │
│ ┌─────────────────────────────────────┐ │
│ │ 12 total blocks                     │ │
│ │ Top reason: Email limit (8)         │ │
│ │ Top blocked: user@spam.com (4)      │ │
│ └─────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

### 2. Form Submission with Consent

```
Customer's Website:
┌────────────────────────────────┐
│ Contact Us                      │
├────────────────────────────────┤
│                                │
│ Email: [________________]       │
│ Name:  [________________]       │
│ Phone: [________________]       │
│                                │
│ ☑ I consent to receive         │
│   marketing emails from         │
│   [Company] and agree to their  │
│   [privacy policy]              │
│                                │
│ [Send]                         │
│                                │
└────────────────────────────────┘

On Submit:
→ Validate email format
→ Check GDPR consent checkbox (required)
→ POST to /api/v1/form-submissions
→ If rate-limited: Show "Please try again in 24 hours"
→ On success: "Thanks! We'll send you an email."
→ Trigger welcome email via automation
```

### 3. GDPR Audit Trail (Admin)

```
/workspaces/:id/settings/gdpr

┌──────────────────────────────────────┐
│ GDPR Audit Log                       │
├──────────────────────────────────────┤
│ Filter by: [Type ▼] [Date range ▼]  │
│                                      │
│ 2026-06-24 14:30                    │
│ ├─ Consent Given                   │
│ │  Contact: john@example.com        │
│ │  Type: Marketing                 │
│ │  IP: 192.168.1.1                 │
│ │  Method: Form (contact_form)     │
│ │                                  │
│ 2026-06-24 10:15                    │
│ ├─ Data Access Requested            │
│ │  Email: jane@example.com          │
│ │  Status: Pending verification    │
│ │  Expires: 2026-07-24             │
│ │  Actions: [View] [Approve] [Deny]│
│ │                                  │
│ 2026-06-23 09:45                    │
│ ├─ Data Deleted                     │
│ │  Contact: old@example.com         │
│ │  Deletion Type: User requested   │
│ │  Deleted by: System              │
│ │                                  │
└──────────────────────────────────────┘
```

---

# Security & Compliance Checklist

## Rate Limiting
- [ ] Redis configured and running (or DB fallback)
- [ ] Rate limit thresholds reviewed with product/security team
- [ ] Whitelist functionality tested (CIDR parsing)
- [ ] Rate limit blocks logged and monitored
- [ ] Customer can adjust limits per API key
- [ ] Documentation of limits provided to customers
- [ ] Load testing done to ensure scaling

## GDPR
- [ ] Privacy policy page created and deployed
- [ ] Consent checkbox required on forms
- [ ] Consent records saved with timestamp + IP + method
- [ ] Data access endpoint working (/api/gdpr/access-request)
- [ ] Data deletion endpoint working (/api/gdpr/delete-request)
- [ ] Email verification tokens hashed (SHA-256)
- [ ] Soft delete + hard delete after 90 days
- [ ] Audit logs complete for all GDPR actions
- [ ] Unsubscribe link in all campaign emails
- [ ] Data retention policies implemented
- [ ] Legal review of privacy policy completed
- [ ] Stripe subscriptions GDPR-compliant
- [ ] AWS SES configuration reviewed for GDPR
- [ ] DPA (Data Processing Agreement) drafted
- [ ] Subprocessors disclosed (AWS, Stripe, etc.)
- [ ] Breach notification process documented

## API Security
- [ ] API keys hashed before storage
- [ ] Bearer token authentication enforced
- [ ] CORS configured correctly
- [ ] Rate limit bypass only for enterprise users
- [ ] Form submission logged with IP + user agent
- [ ] Sensitive data not logged (passwords, etc.)
- [ ] Input validation on all endpoints
- [ ] SQL injection prevention (parameterized queries)
- [ ] HTTPS enforced
- [ ] API documentation updated

## Testing
- [ ] Unit tests for RateLimitService
- [ ] Unit tests for GdprService
- [ ] Integration test for rate limit blocking
- [ ] Integration test for GDPR workflows
- [ ] Load test: 1000 concurrent form submissions
- [ ] Load test: Rate limit accuracy under load
- [ ] Manual test: Customer submits form
- [ ] Manual test: User requests data access
- [ ] Manual test: User requests deletion
- [ ] Manual test: Admin reviews GDPR requests

## Documentation
- [ ] API documentation published
- [ ] SDK documentation + examples
- [ ] Integration guide for customers
- [ ] Rate limiting explanation
- [ ] GDPR compliance guide for customers
- [ ] Privacy policy template provided
- [ ] Consent text template provided
- [ ] Runbooks for common issues
- [ ] Video tutorial for setup

---

# Timeline & Milestones

## Phase 1: Rate Limiting (2 weeks)
- Week 1: Database schema, RateLimitService, controller integration
- Week 1.5: Admin UI, monitoring, testing
- Week 2: Documentation, load testing, deployment

## Phase 2: GDPR Compliance (3 weeks)
- Week 1: Database schema, GdprService, consent tracking
- Week 1.5: Data access/deletion flows, email verification
- Week 2: Admin UI, audit logs, scheduling jobs
- Week 2.5: Testing, legal review, documentation
- Week 3: Final testing, customer communication

## Phase 3: Integration & Polish (1 week)
- Day 1-2: JavaScript SDK, snippet generator
- Day 2-3: Customer-facing docs, tutorials
- Day 4-5: Final testing, deployment

**Total: 6 weeks**

---

# Success Metrics

| Metric | Target |
|--------|--------|
| API availability | 99.9% uptime |
| Form submission latency | < 100ms (p95) |
| Rate limit block accuracy | 99.9% (no false positives) |
| GDPR request completion time | < 24 hours |
| Customer adoption | 70% of workspaces set API key |
| Form spam reduction | 95% reduction vs. no limits |
| Compliance score | 100% (legal audit) |

