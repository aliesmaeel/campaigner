<?php

namespace App\Console\Commands;

use App\Support\SiteSeoHtmlRenderer;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('seo:render-html')]
#[Description('Bake admin-managed SEO meta tags into the frontend build index.html files')]
class RenderSiteSeoHtml extends Command
{
    public function handle(): int
    {
        $buildPath = SiteSeoHtmlRenderer::buildPath();
        $templatePath = SiteSeoHtmlRenderer::templatePath();

        if (!is_dir($buildPath)) {
            $this->error("Frontend build directory not found: {$buildPath}");
            $this->line('Run `npm run build` in frontend/ first, or set FRONTEND_BUILD_PATH.');

            return self::FAILURE;
        }

        if (!is_file($templatePath)) {
            $this->error("Frontend build index.html not found: {$templatePath}");
            $this->line('Run `npm run build` in frontend/ first.');

            return self::FAILURE;
        }

        try {
            $written = SiteSeoHtmlRenderer::renderAll();
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->info('Rendered SEO HTML for ' . count($written) . ' path(s):');
        foreach ($written as $path) {
            $this->line("  - {$path}");
        }

        return self::SUCCESS;
    }
}
