<?php

namespace App\Services;

use Dompdf\Dompdf;
use Dompdf\Options;

class EngagementReportPdfService
{
    /**
     * @param  array{summary: array, links?: list<array>, campaigns?: list<array>}  $engagement
     */
    public function download(array $engagement, string $title, string $filename): \Symfony\Component\HttpFoundation\Response
    {
        $html = view('reports.engagement-pdf', [
            'title'      => $title,
            'themeName'  => $engagement['theme_name'] ?? null,
            'summary'    => $engagement['summary'] ?? [],
            'links'      => $engagement['links'] ?? [],
            'campaigns'  => $engagement['campaigns'] ?? [],
            'period'     => $engagement['period'] ?? null,
            'generated'  => now()->toDayDateTimeString(),
        ])->render();

        $options = new Options();
        $options->set('isRemoteEnabled', false);
        $options->set('isHtml5ParserEnabled', true);
        $options->set('defaultFont', 'DejaVu Sans');

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        $pdf = $dompdf->output();

        return response($pdf, 200, [
            'Content-Type'        => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
    }

    public function filenameFor(string $label): string
    {
        $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower($label)) ?: 'report';

        return trim($slug, '-').'-engagement.pdf';
    }
}
