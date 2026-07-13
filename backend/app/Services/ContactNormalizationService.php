<?php

namespace App\Services;

class ContactNormalizationService
{
    /** @var array<string, list<string>> */
    public const KNOWN_FIELDS = [
        'email'         => ['email', 'e-mail', 'email address', 'emailaddress', 'mail', 'user_email', 'email_address', 'contact_email'],
        'full_name'     => ['name', 'full name', 'fullname', 'full_name', 'contact name', 'client name', 'customer name'],
        'first_name'    => ['first name', 'firstname', 'first_name', 'given name', 'forename', 'fname'],
        'last_name'     => ['last name', 'lastname', 'last_name', 'surname', 'family name', 'lname'],
        'phone'         => ['phone', 'mobile', 'phone mobile', 'mobile number', 'phone number', 'phone_number', 'tel', 'telephone', 'cell', 'contact_number'],
        'date_of_birth' => ['date of birth', 'dob', 'birthday', 'birth date'],
        'notes'         => ['notes', 'note', 'comments', 'comment', 'description', 'remarks', 'message', 'body', 'enquiry', 'inquiry', 'your message'],
        'company'       => ['company', 'company name', 'company_name', 'organization', 'business name', 'business_name'],
        'business_type' => ['business type', 'business_type', 'businesstype', 'industry', 'sector', 'business category', 'business_category'],
        'subject'       => ['subject', 'topic', 'regarding', 're', 'subject line', 'subject_line'],
        'job_title'     => ['job title', 'job_title', 'position', 'role', 'job role', 'title'],
        'tags'          => ['tags', 'tag', 'labels', 'label', 'categories', 'category', 'groups', 'group', 'segments', 'segment'],
    ];

    /**
     * Parse a spreadsheet tags cell into individual tag names.
     *
     * @return list<string>
     */
    public function parseTags(string $value): array
    {
        $tags = [];
        $seen = [];

        foreach (preg_split('/\s*,\s*/', $value) as $part) {
            $tag = trim($part, " \t\n\r\0\x0B\"'");

            if ($tag === '') {
                continue;
            }

            $key = strtolower($tag);

            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $tags[] = $tag;
            }
        }

        return $tags;
    }

    /**
     * Map CSV/XLSX header row to column indices (import flow).
     *
     * @param  list<string>  $headers
     * @return array<string, int>
     */
    public function autoDetectHeaderMapping(array $headers): array
    {
        $mapping = [];

        foreach ($headers as $index => $header) {
            $normalized = strtolower(trim((string) $header));
            $matched = false;

            foreach (self::KNOWN_FIELDS as $field => $aliases) {
                if (in_array($normalized, $aliases, true) && ! array_key_exists($field, $mapping)) {
                    $mapping[$field] = $index;
                    $matched = true;
                    break;
                }
            }

            if (! $matched && $normalized !== '') {
                $mapping['custom:' . trim((string) $header)] = $index;
            }
        }

        return $mapping;
    }

    /**
     * Map a spreadsheet row using column-index field mapping (import flow).
     *
     * @param  list<string>  $row
     * @param  array<string, int>  $fieldMapping
     * @return array<string, mixed>
     */
    public function mapRowToContactData(array $row, array $fieldMapping): array
    {
        $data = [];
        $customFields = [];

        foreach ($fieldMapping as $field => $columnIndex) {
            if (! isset($row[$columnIndex]) || trim((string) $row[$columnIndex]) === '') {
                continue;
            }

            $value = trim((string) $row[$columnIndex]);

            if (str_starts_with($field, 'custom:')) {
                $customFields[substr($field, 7)] = $value;
            } elseif ($field === 'tags') {
                $parsedTags = $this->parseTags($value);

                if (! empty($parsedTags)) {
                    $data['_tags'] = array_values(array_unique(array_merge(
                        $data['_tags'] ?? [],
                        $parsedTags
                    )));
                }
            } else {
                $this->assignStandardField($data, $field, $value);
            }
        }

        if (! empty($customFields)) {
            $data['custom_fields'] = $customFields;
        }

        return $data;
    }

    /**
     * Normalize a form/API payload (key-value) into contact attributes.
     *
     * @param  array<string, mixed>  $rawData
     * @param  array<string, list<string>>|null  $fieldMapping
     * @return array<string, mixed>
     */
    public function normalizePayload(
        array $rawData,
        ?array $fieldMapping = null,
        string $formType = 'form',
        ?string $ipAddress = null,
        ?string $userAgent = null,
    ): array {
        $mapped = $fieldMapping
            ? $this->applyFieldMapping($rawData, $fieldMapping)
            : $this->autoDetectPayloadFields($rawData);

        $data = [];
        $extraCustom = [];

        foreach ($mapped as $field => $value) {
            if ($value === null || $value === '') {
                continue;
            }

            if ($field === 'tags') {
                if (is_array($value)) {
                    $parsedTags = array_values(array_filter(array_map(
                        static fn ($t) => is_scalar($t) ? trim((string) $t) : '',
                        $value,
                    )));
                } else {
                    $tagString = trim((string) $value);
                    // Shopify / Python-ish list: "['here']" or "['a', 'b']"
                    if (preg_match('/^\[(.*)\]$/s', $tagString, $m)) {
                        $tagString = $m[1];
                    }
                    $parsedTags = $this->parseTags($tagString);
                }

                if ($parsedTags !== []) {
                    $data['_tags'] = array_values(array_unique(array_merge(
                        $data['_tags'] ?? [],
                        $parsedTags,
                    )));
                }
                continue;
            }

            if (in_array($field, ['email', 'first_name', 'last_name', 'phone', 'date_of_birth', 'notes'], true)) {
                $scalar = $this->stringifyScalar($value);
                if ($scalar !== null) {
                    $this->assignStandardField($data, $field, $scalar);
                }
            } elseif ($field === 'full_name') {
                $scalar = $this->stringifyScalar($value);
                if ($scalar !== null) {
                    $this->assignStandardField($data, 'full_name', $scalar);
                }
            } else {
                $scalar = $this->stringifyScalar($value);
                if ($scalar !== null) {
                    $extraCustom[$field] = $scalar;
                }
            }
        }

        $nameFormat = $this->detectNameFormat($data);

        $customFields = array_merge($data['custom_fields'] ?? [], $extraCustom, [
            'form_type' => $formType,
            'submitted_at' => now()->toIso8601String(),
            'name_format' => $nameFormat,
            'field_mapping_used' => $fieldMapping ? 'custom' : 'auto',
            'raw_submission' => $rawData,
            'mapped_submission' => $mapped,
        ]);

        if ($ipAddress) {
            $customFields['submission_ip'] = $ipAddress;
        }
        if ($userAgent) {
            $customFields['user_agent'] = $userAgent;
        }

        unset($data['custom_fields']);
        $data['custom_fields'] = $customFields;
        $data['name_format'] = $nameFormat;

        return $data;
    }

    /**
     * @param  array<string, mixed>  $sampleSubmission
     * @return array<string, list<string>>
     */
    public function generateMappingSuggestions(array $sampleSubmission): array
    {
        $suggestions = [];
        $detected = $this->autoDetectPayloadFields($sampleSubmission);

        foreach ($detected as $field => $value) {
            if ($value === null || $value === '') {
                continue;
            }

            foreach ($sampleSubmission as $key => $origValue) {
                $origScalar = $this->stringifyScalar($origValue);
                $valueScalar = is_array($value) ? null : $this->stringifyScalar($value);
                if ($origScalar !== null && $valueScalar !== null && $origScalar === $valueScalar) {
                    $suggestions[$field][] = (string) $key;
                }
            }
        }

        return $suggestions;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function assignStandardField(array &$data, string $field, string $value): void
    {
        switch ($field) {
            case 'full_name':
                $parts = preg_split('/\s+/', $value, 2);
                if (! isset($data['first_name'])) {
                    $data['first_name'] = $parts[0];
                }
                if (! isset($data['last_name'])) {
                    $data['last_name'] = $parts[1] ?? '';
                }
                break;
            case 'date_of_birth':
                $parsed = strtotime($value);
                if ($parsed) {
                    $data[$field] = date('Y-m-d', $parsed);
                }
                break;
            case 'phone':
                $data[$field] = preg_replace('/[^\d+\-\s\(\)]/', '', $value);
                break;
            default:
                $data[$field] = $value;
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function detectNameFormat(array $data): string
    {
        if (! empty($data['first_name']) && ! empty($data['last_name'])) {
            return 'first_last';
        }

        if (! empty($data['first_name']) && empty($data['last_name'])) {
            return 'first_only';
        }

        return 'unknown';
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, string|null>
     */
    private function autoDetectPayloadFields(array $data): array
    {
        $mapped = [];

        foreach (self::KNOWN_FIELDS as $field => $aliases) {
            if ($field === 'tags') {
                $rawTags = $this->findRawValueByKeys($data, $aliases);
                if ($rawTags !== null && $rawTags !== '') {
                    $mapped[$field] = $rawTags;
                }
                continue;
            }

            $value = $this->findValueByKeys($data, $aliases);
            if ($value !== null) {
                $mapped[$field] = $value;
            }
        }

        $usedKeys = array_keys(array_filter($mapped, fn ($v) => $v !== null && $v !== ''));

        foreach ($data as $key => $value) {
            if ($value === null || $value === '') {
                continue;
            }

            $normalizedKey = strtolower(str_replace(['_', ' '], '', (string) $key));
            $isKnown = false;

            foreach (self::KNOWN_FIELDS as $aliases) {
                foreach ($aliases as $alias) {
                    if ($normalizedKey === strtolower(str_replace(['_', ' '], '', $alias))) {
                        $isKnown = true;
                        break 2;
                    }
                }
            }

            if (! $isKnown && ! in_array($key, $usedKeys, true)) {
                $scalar = $this->stringifyScalar($value);
                if ($scalar !== null) {
                    $mapped[(string) $key] = $scalar;
                }
            }
        }

        return $mapped;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, list<string>>  $mapping
     * @return array<string, string|null>
     */
    private function applyFieldMapping(array $data, array $mapping): array
    {
        $mapped = [];

        foreach ($mapping as $standardField => $fieldOptions) {
            $options = is_array($fieldOptions) ? $fieldOptions : [$fieldOptions];

            if ($standardField === 'tags') {
                $rawTags = $this->findRawValueByKeys($data, $options);
                if ($rawTags !== null && $rawTags !== '') {
                    $mapped[$standardField] = $rawTags;
                }
                continue;
            }

            $value = $this->findValueByKeys($data, $options);

            if ($value !== null) {
                $mapped[$standardField] = $value;
            }
        }

        foreach ($data as $key => $value) {
            if ($value === null || $value === '') {
                continue;
            }

            $alreadyMapped = false;
            foreach ($mapping as $fieldOptions) {
                $options = is_array($fieldOptions) ? $fieldOptions : [$fieldOptions];
                if ($this->findValueByKeys([$key => $value], $options) !== null) {
                    $alreadyMapped = true;
                    break;
                }
            }

            if (! $alreadyMapped && ! isset($mapped[$key])) {
                $scalar = $this->stringifyScalar($value);
                if ($scalar !== null) {
                    $mapped[(string) $key] = $scalar;
                }
            }
        }

        return $mapped;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<string>  $keys
     */
    private function findValueByKeys(array $data, array $keys): ?string
    {
        $raw = $this->findRawValueByKeys($data, $keys);

        return $this->stringifyScalar($raw);
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  list<string>  $keys
     */
    private function findRawValueByKeys(array $data, array $keys): mixed
    {
        foreach ($keys as $key) {
            if (array_key_exists($key, $data) && $data[$key] !== null && $data[$key] !== '') {
                return $data[$key];
            }

            foreach ($data as $dataKey => $dataValue) {
                if ($dataValue === null || $dataValue === '') {
                    continue;
                }

                if (strtolower((string) $dataKey) === strtolower($key)) {
                    return $dataValue;
                }

                $keyVariant = str_replace('_', ' ', $key);
                $dataKeyVariant = str_replace('_', ' ', (string) $dataKey);

                if (strtolower($dataKeyVariant) === strtolower($keyVariant)) {
                    return $dataValue;
                }
            }
        }

        return null;
    }

    /** @return string|null null for arrays/objects (avoid "Array to string conversion") */
    private function stringifyScalar(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_bool($value)) {
            return $value ? '1' : '0';
        }
        if (is_array($value) || is_object($value)) {
            return null;
        }

        return (string) $value;
    }
}
