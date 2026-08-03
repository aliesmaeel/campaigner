<?php

namespace App\Support;

/**
 * Pull contact fields out of free-text chat messages.
 */
class ContactFieldExtractor
{
    /**
     * @return array{email?: string, first_name?: string, last_name?: string, phone?: string, notes?: string}
     */
    public static function fromText(string $text): array
    {
        $out = [];
        $raw = trim($text);
        if ($raw === '') {
            return $out;
        }

        if (preg_match('/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i', $raw, $m)) {
            $out['email'] = strtolower($m[0]);
        }

        if (preg_match('/\b(?:first[_\s-]?name|fname)\s*[:=]\s*([^\n,;]+)/i', $raw, $m)) {
            $out['first_name'] = trim($m[1]);
        }
        if (preg_match('/\b(?:last[_\s-]?name|lname|surname)\s*[:=]\s*([^\n,;]+)/i', $raw, $m)) {
            $out['last_name'] = trim($m[1]);
        }
        if (preg_match('/\b(?:full[_\s-]?name|name)\s*[:=]\s*([^\n,;]+)/i', $raw, $m)) {
            self::applyFullName($out, trim($m[1]));
        }

        if (preg_match('/\b(?:phone|mobile|tel)\s*[:=]\s*([+\d][\d\s\-().]{5,})/i', $raw, $m)) {
            $out['phone'] = self::normalizePhone($m[1]);
        } elseif (preg_match('/(?<![A-Z0-9._%+\-@])(\+?\d[\d\s\-().]{7,}\d)/', $raw, $m)
            && ! str_contains($m[1], '@')) {
            // Avoid treating campaign IDs as phones when too short; require 8+ digits.
            $digits = preg_replace('/\D+/', '', $m[1]);
            if (strlen((string) $digits) >= 8) {
                $out['phone'] = self::normalizePhone($m[1]);
            }
        }

        if (preg_match('/\b(?:notes?|about)\s*[:=]\s*(.+)$/is', $raw, $m)) {
            $out['notes'] = trim($m[1]);
        }

        // "John Smith <email@x.com>" or "John Smith, email@x.com"
        if (empty($out['first_name']) && preg_match(
            '/^\s*([A-Za-z][A-Za-z\'\-]+(?:\s+[A-Za-z][A-Za-z\'\-]+)+)\s*(?:<|,|\s+)\s*[A-Z0-9._%+\-]+@/i',
            $raw,
            $m
        )) {
            self::applyFullName($out, trim($m[1]));
        }

        // Single-token reply while collecting a specific field is handled by caller.

        return array_filter($out, static fn ($v) => $v !== null && $v !== '');
    }

    /**
     * @param  array<string, mixed>  $out
     */
    private static function applyFullName(array &$out, string $name): void
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];
        if ($parts === []) {
            return;
        }
        if (count($parts) === 1) {
            $out['first_name'] = $parts[0];

            return;
        }
        $out['first_name'] = array_shift($parts);
        $out['last_name'] = implode(' ', $parts);
    }

    private static function normalizePhone(string $phone): string
    {
        return trim(preg_replace('/\s+/', ' ', $phone) ?? $phone);
    }
}
