<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminProposalController extends Controller
{
    private const ALLOWED_TAGS = '<p><br><strong><b><em><i><u><ul><ol><li><a>';

    public function preview(Request $request): Response
    {
        $validated = $request->validate([
            'client_company_name' => 'nullable|string|max:255',
            'proposal_date' => 'nullable|string|max:100',
            'account_executive_name' => 'nullable|string|max:255',
            'custom_enterprise_terms' => 'nullable|string|max:20000',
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
        $html = $this->replaceRichField(
            $html,
            '[Custom Enterprise Terms]',
            $validated['custom_enterprise_terms'] ?? null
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
                '/<span class="placeholder">' . preg_quote($replacement, '/') . '<\/span>/',
                $replacement,
                $html
            ) ?? $html;
            $html = preg_replace(
                '/<span style="color: var\(--accent-amber\); font-style: italic;">' . preg_quote($replacement, '/') . '<\/span>/',
                $replacement,
                $html
            ) ?? $html;
        }

        return $html;
    }

    private function replaceRichField(string $html, string $placeholder, ?string $value): string
    {
        $trimmed = trim((string) $value);
        if ($trimmed === '') {
            return $html;
        }

        $replacement = $this->sanitizeRichHtml($trimmed);
        if ($replacement === '') {
            return $html;
        }

        $html = str_replace($placeholder, $replacement, $html);
        $html = str_replace(
            '<div class="enterprise-terms-content placeholder">' . $replacement . '</div>',
            '<div class="enterprise-terms-content">' . $replacement . '</div>',
            $html
        );

        return $html;
    }

    private function sanitizeRichHtml(string $html): string
    {
        if (!str_contains($html, '<')) {
            return nl2br(htmlspecialchars($html, ENT_QUOTES | ENT_HTML5, 'UTF-8'), false);
        }

        $clean = strip_tags($html, self::ALLOWED_TAGS);
        $clean = preg_replace('/\s(on\w+|style|class)\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $clean) ?? $clean;
        $clean = preg_replace_callback(
            '/<a\s+([^>]*href\s*=\s*["\'])([^"\']*)(["\'][^>]*)>/i',
            static function (array $matches): string {
                $href = trim($matches[2]);
                if ($href === '' || !preg_match('#^(https?://|mailto:)#i', $href)) {
                    return '<a>';
                }

                return '<a href="' . htmlspecialchars($href, ENT_QUOTES | ENT_HTML5, 'UTF-8') . '" rel="noopener noreferrer">';
            },
            $clean
        ) ?? $clean;

        return trim($clean);
    }
}
