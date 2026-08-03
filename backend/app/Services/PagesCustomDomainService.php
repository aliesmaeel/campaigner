<?php

namespace App\Services;

use App\Jobs\ProvisionPagesCustomDomainSsl;
use App\Models\Workspace;
use App\Support\PagesSubdomain;
use App\Support\WorkspaceSending;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Process;
use InvalidArgumentException;
use RuntimeException;

class PagesCustomDomainService
{
    public function __construct(
        private SendingDomainDnsChecker $dnsChecker,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function status(Workspace $workspace): array
    {
        PagesSubdomain::ensureForWorkspace($workspace);
        $workspace->refresh();

        $cnameTarget = $this->cnameTarget($workspace);

        return [
            'custom_domain' => $workspace->custom_domain,
            'status' => $workspace->custom_domain_status ?: 'none',
            'error' => $workspace->custom_domain_error,
            'verified_at' => $workspace->custom_domain_verified_at?->toIso8601String(),
            'ssl_expires_at' => $workspace->ssl_expires_at?->toIso8601String(),
            'cname_target' => $cnameTarget,
            'dns_records' => $workspace->custom_domain ? [[
                'type' => 'CNAME',
                'name' => $workspace->custom_domain,
                'value' => $cnameTarget,
                'purpose' => 'Point your domain at SwiftCampaign pages',
            ]] : [],
            'pages_subdomain' => $workspace->pages_subdomain,
            'ssl_enabled' => (bool) config('services.campaigner.pages_ssl_enabled'),
            'public_base_url' => $this->publicBaseUrl($workspace),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function start(Workspace $workspace, string $domain): array
    {
        PagesSubdomain::ensureForWorkspace($workspace);
        $domain = WorkspaceSending::normalizeDomain($domain);

        if (! WorkspaceSending::isValidDomain($domain)) {
            throw new InvalidArgumentException('Enter a valid domain (e.g. pages.yourbrand.com).');
        }

        $pagesDomain = strtolower((string) config('services.campaigner.pages_domain', 'pages.swiftcampaign.net'));
        if ($domain === $pagesDomain || str_ends_with($domain, '.' . $pagesDomain)) {
            throw new InvalidArgumentException('Use your own domain, not a SwiftCampaign pages subdomain.');
        }

        $claimed = Workspace::query()
            ->where('custom_domain', $domain)
            ->where('id', '!=', $workspace->id)
            ->exists();

        if ($claimed) {
            throw new InvalidArgumentException('That domain is already connected to another workspace.');
        }

        // Re-saving the same domain while already live / provisioning — don't wipe status.
        if (
            $workspace->custom_domain === $domain
            && in_array($workspace->custom_domain_status, ['active', 'pending_ssl'], true)
        ) {
            return $this->status($workspace);
        }

        $workspace->update([
            'custom_domain' => $domain,
            'custom_domain_status' => 'pending_dns',
            'custom_domain_error' => null,
            'custom_domain_verified_at' => null,
            'ssl_expires_at' => null,
        ]);

        return $this->status($workspace->fresh());
    }

    /**
     * @return array<string, mixed>
     */
    public function checkDns(Workspace $workspace): array
    {
        if (! $workspace->custom_domain) {
            throw new InvalidArgumentException('Add a custom domain first.');
        }

        PagesSubdomain::ensureForWorkspace($workspace);
        $target = $this->cnameTarget($workspace);
        $check = $this->dnsChecker->verifyCname($workspace->custom_domain, $target);
        $cnameOk = ($check['check_status'] ?? '') === 'verified';

        // Already live — re-check DNS but do not demote or re-run Certbot on success.
        if ($workspace->custom_domain_status === 'active') {
            if (! $cnameOk) {
                $workspace->update([
                    'custom_domain_status' => 'pending_dns',
                    'custom_domain_error' => $check['check_message'] ?? 'CNAME not found yet.',
                ]);

                return array_merge($this->status($workspace->fresh()), [
                    'dns_check' => $check,
                ]);
            }

            $workspace->update([
                'custom_domain_error' => null,
            ]);

            return array_merge($this->status($workspace->fresh()), [
                'dns_check' => $check,
                'already_active' => true,
            ]);
        }

        // SSL job already queued — don't reset status or dispatch again.
        if ($workspace->custom_domain_status === 'pending_ssl') {
            return array_merge($this->status($workspace->fresh()), [
                'dns_check' => $check,
                'ssl_in_progress' => true,
            ]);
        }

        if (! $cnameOk) {
            $workspace->update([
                'custom_domain_status' => 'pending_dns',
                'custom_domain_error' => $check['check_message'] ?? 'CNAME not found yet.',
            ]);

            return array_merge($this->status($workspace->fresh()), [
                'dns_check' => $check,
            ]);
        }

        if (! config('services.campaigner.pages_ssl_enabled')) {
            $workspace->update([
                'custom_domain_status' => 'active',
                'custom_domain_error' => null,
                'custom_domain_verified_at' => now(),
            ]);

            return array_merge($this->status($workspace->fresh()), [
                'dns_check' => $check,
                'ssl_skipped' => true,
            ]);
        }

        $workspace->update([
            'custom_domain_status' => 'pending_ssl',
            'custom_domain_error' => null,
            'custom_domain_verified_at' => now(),
        ]);

        ProvisionPagesCustomDomainSsl::dispatch($workspace->id);

        return array_merge($this->status($workspace->fresh()), [
            'dns_check' => $check,
        ]);
    }

    public function provisionSsl(Workspace $workspace): void
    {
        if (! $workspace->custom_domain) {
            throw new RuntimeException('Workspace has no custom domain.');
        }

        if (! config('services.campaigner.pages_ssl_enabled')) {
            $workspace->update([
                'custom_domain_status' => 'active',
                'custom_domain_error' => null,
                'custom_domain_verified_at' => $workspace->custom_domain_verified_at ?? now(),
            ]);

            return;
        }

        $domain = $workspace->custom_domain;
        $snippetDir = rtrim((string) config('services.campaigner.pages_nginx_snippet_path'), '/');
        $webroot = (string) config('services.campaigner.pages_webroot');
        $sock = (string) config('services.campaigner.pages_php_fpm_sock');
        $certbot = (string) config('services.campaigner.pages_certbot_bin', 'certbot');
        $reloadCmd = (string) config('services.campaigner.pages_nginx_reload_cmd', 'nginx -s reload');

        if (! is_dir($snippetDir) && ! @mkdir($snippetDir, 0755, true) && ! is_dir($snippetDir)) {
            throw new RuntimeException("Cannot create nginx snippet directory: {$snippetDir}");
        }

        $confPath = $snippetDir . '/' . $this->safeFilename($domain) . '.conf';
        $httpBlock = $this->nginxHttpOnlyBlock($domain, $webroot, $sock);
        if (file_put_contents($confPath, $httpBlock) === false) {
            throw new RuntimeException("Cannot write nginx config: {$confPath}");
        }

        $this->runShell($reloadCmd);

        $certbotResult = Process::timeout(180)->run([
            'sudo',
            $certbot,
            'certonly',
            '--nginx',
            '-d',
            $domain,
            '--non-interactive',
            '--agree-tos',
            '--register-unsafely-without-email',
            '--keep-until-expiring',
        ]);

        if (! $certbotResult->successful()) {
            Log::error('Certbot failed for custom pages domain', [
                'domain' => $domain,
                'output' => $certbotResult->output() . $certbotResult->errorOutput(),
            ]);
            throw new RuntimeException('SSL certificate issuance failed: ' . trim($certbotResult->errorOutput() ?: $certbotResult->output()));
        }

        $sslBlock = $this->nginxSslBlock($domain, $webroot, $sock);
        if (file_put_contents($confPath, $sslBlock) === false) {
            throw new RuntimeException("Cannot write SSL nginx config: {$confPath}");
        }

        $this->runShell($reloadCmd);

        $workspace->update([
            'custom_domain_status' => 'active',
            'custom_domain_error' => null,
            'ssl_expires_at' => now()->addDays(90),
        ]);
    }

    public function remove(Workspace $workspace): array
    {
        $domain = $workspace->custom_domain;

        if ($domain && config('services.campaigner.pages_ssl_enabled')) {
            $snippetDir = rtrim((string) config('services.campaigner.pages_nginx_snippet_path'), '/');
            $confPath = $snippetDir . '/' . $this->safeFilename($domain) . '.conf';
            if (is_file($confPath)) {
                @unlink($confPath);
                try {
                    $this->runShell((string) config('services.campaigner.pages_nginx_reload_cmd', 'nginx -s reload'));
                } catch (\Throwable $e) {
                    Log::warning('nginx reload after custom domain remove failed', [
                        'domain' => $domain,
                        'error' => $e->getMessage(),
                    ]);
                }
            }
        }

        $workspace->update([
            'custom_domain' => null,
            'custom_domain_status' => 'none',
            'custom_domain_error' => null,
            'custom_domain_verified_at' => null,
            'ssl_expires_at' => null,
        ]);

        return $this->status($workspace->fresh());
    }

    public function markError(Workspace $workspace, string $message): void
    {
        $workspace->update([
            'custom_domain_status' => 'error',
            'custom_domain_error' => $message,
        ]);
    }

    public function cnameTarget(Workspace $workspace): string
    {
        $sub = $workspace->pages_subdomain ?: PagesSubdomain::ensureForWorkspace($workspace);
        $pagesDomain = (string) config('services.campaigner.pages_domain', 'pages.swiftcampaign.net');

        return strtolower($sub . '.' . $pagesDomain);
    }

    public function publicBaseUrl(Workspace $workspace): ?string
    {
        if ($workspace->custom_domain && $workspace->custom_domain_status === 'active') {
            $scheme = config('services.campaigner.pages_scheme', 'https');

            return rtrim("{$scheme}://{$workspace->custom_domain}", '/');
        }

        if ($workspace->pages_subdomain) {
            return PagesSubdomain::publicBaseUrl($workspace->pages_subdomain);
        }

        return null;
    }

    private function safeFilename(string $domain): string
    {
        return preg_replace('/[^a-z0-9.-]+/', '_', strtolower($domain)) ?: 'domain';
    }

    private function runShell(string $command): void
    {
        $result = Process::timeout(60)->run($command);
        if (! $result->successful()) {
            throw new RuntimeException('Command failed: ' . $command . ' — ' . trim($result->errorOutput() ?: $result->output()));
        }
    }

    private function nginxHttpOnlyBlock(string $domain, string $webroot, string $sock): string
    {
        return <<<NGINX
# Auto-generated by SwiftCampaign — do not edit by hand
server {
    listen 80;
    listen [::]:80;

    server_name {$domain};

    root {$webroot};
    index index.php index.html;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \\.php\$ {
        include fastcgi_params;

        fastcgi_pass {$sock};

        fastcgi_index index.php;

        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
    }
}

NGINX;
    }

    private function nginxSslBlock(string $domain, string $webroot, string $sock): string
    {
        return <<<NGINX
# Auto-generated by SwiftCampaign — do not edit by hand
server {
    listen 80;
    listen [::]:80;

    server_name {$domain};

    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;

    server_name {$domain};

    root {$webroot};
    index index.php index.html;

    ssl_certificate /etc/letsencrypt/live/{$domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/{$domain}/privkey.pem;

    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    include /etc/nginx/global_settings;

    client_max_body_size 100M;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \\.php\$ {
        include fastcgi_params;

        fastcgi_pass {$sock};

        fastcgi_index index.php;

        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
    }

    location ~ /\.(ht|git|svn) {
        deny all;
    }
}

NGINX;
    }
}
