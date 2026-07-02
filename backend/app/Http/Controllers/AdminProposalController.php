<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminProposalController extends Controller
{
    public function preview(Request $request): Response
    {
        $validated = $request->validate([
            'client_company_name' => 'nullable|string|max:255',
            'proposal_date' => 'nullable|string|max:100',
            'account_executive_name' => 'nullable|string|max:255',
            'custom_enterprise_terms' => 'nullable|string|max:5000',
        ]);

        $path = dirname(base_path()) . DIRECTORY_SEPARATOR . 'docs' . DIRECTORY_SEPARATOR . 'proposal' . DIRECTORY_SEPARATOR . 'index.html';
        if (!is_readable($path)) {
            return response()->json(['message' => 'Proposal template not found'], 404);
        }

        $html = file_get_contents($path);
        if ($html === false) {
            return response()->json(['message' => 'Failed to read proposal template'], 500);
        }

        $html = $this->replaceField($html, '[Client Company Name]', $validated['client_company_name'] ?? null);
        $html = $this->replaceField($html, '[Proposal Date]', $validated['proposal_date'] ?? null);
        $html = $this->replaceField($html, '[Account Executive Name]', $validated['account_executive_name'] ?? null);
        $html = $this->replaceField(
            $html,
            '[Custom Enterprise Terms]',
            $validated['custom_enterprise_terms'] ?? null,
            multiline: true
        );

        return response($html, 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function replaceField(string $html, string $placeholder, ?string $value, bool $multiline = false): string
    {
        $trimmed = trim((string) $value);
        if ($trimmed === '') {
            return $html;
        }

        $escaped = htmlspecialchars($trimmed, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $replacement = $multiline ? nl2br($escaped, false) : $escaped;

        $html = str_replace($placeholder, $replacement, $html);
        $html = str_replace(
            '<dd class="placeholder">' . $replacement . '</dd>',
            '<dd>' . $replacement . '</dd>',
            $html
        );

        if ($placeholder === '[Client Company Name]') {
            $html = preg_replace(
                '/<span style="color: var\(--accent-amber\); font-style: italic;">' . preg_quote($replacement, '/') . '<\/span>/',
                $replacement,
                $html
            ) ?? $html;
        }

        return $html;
    }
}
