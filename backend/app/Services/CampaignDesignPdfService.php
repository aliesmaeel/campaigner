<?php

namespace App\Services;

use Dompdf\Dompdf;
use Dompdf\Options;
use Symfony\Component\HttpFoundation\Response;

/**
 * Renders a campaign's saved design HTML to a downloadable PDF.
 *
 * Remote images are allowed (email designs almost always reference hosted
 * assets) but only over http(s) and never to private / loopback hosts, so a
 * design cannot be used to make the server fetch internal resources.
 */
class CampaignDesignPdfService
{
    public function download(string $html, string $filename): Response
    {
        $options = new Options();
        $options->set('isRemoteEnabled', true);
        $options->set('isHtml5ParserEnabled', true);
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('chroot', sys_get_temp_dir());
        $options->setAllowedProtocols([
            'data://'  => ['rules' => []],
            'http://'  => ['rules' => [[$this, 'isPublicUrl']]],
            'https://' => ['rules' => [[$this, 'isPublicUrl']]],
        ]);

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($this->prepareHtml($html));
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return response($dompdf->output(), 200, [
            'Content-Type'        => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
    }

    public function filenameFor(string $label, string $extension = 'pdf'): string
    {
        $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower($label)) ?: 'design';

        return (trim($slug, '-') ?: 'design').'-design.'.$extension;
    }

    /**
     * Dompdf protocol rule: only fetch from public hostnames.
     *
     * @return array{0: bool, 1: string|null}
     */
    public function isPublicUrl(string $uri): array
    {
        $host = parse_url($uri, PHP_URL_HOST);
        if (! is_string($host) || $host === '') {
            return [false, 'Missing host'];
        }

        $host = strtolower(trim($host, '[]'));
        if ($host === 'localhost' || str_ends_with($host, '.localhost') || str_ends_with($host, '.local')) {
            return [false, 'Local host not allowed'];
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : $this->resolve($host);
        if ($ips === []) {
            return [false, 'Host could not be resolved'];
        }

        foreach ($ips as $ip) {
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return [false, 'Private address not allowed'];
            }
        }

        return [true, null];
    }

    /** @return list<string> */
    private function resolve(string $host): array
    {
        $ips = [];
        foreach (@dns_get_record($host, DNS_A | DNS_AAAA) ?: [] as $record) {
            if (isset($record['ip'])) {
                $ips[] = $record['ip'];
            } elseif (isset($record['ipv6'])) {
                $ips[] = $record['ipv6'];
            }
        }

        return $ips;
    }

    /** Give bare fragments a document shell so encoding and fonts behave. */
    private function prepareHtml(string $html): string
    {
        if (stripos($html, '<html') !== false) {
            return $html;
        }

        return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>'.$html.'</body></html>';
    }
}
