<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use App\Support\LandingPageStarters;
use App\Support\PagesSubdomain;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class LandingPage extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'public_id',
        'workspace_id',
        'name',
        'slug',
        'status',
        'blocks',
        'styles',
        'thank_you',
        'form_settings',
        'seo',
        'published_at',
    ];

    protected static function booted(): void
    {
        static::creating(function (LandingPage $page) {
            if (! $page->public_id) {
                $page->public_id = (string) Str::uuid();
            }
        });
    }

    public function workspace()
    {
        return $this->belongsTo(Workspace::class);
    }

    public function isPublished(): bool
    {
        return $this->status === 'published';
    }

    public function publicUrl(): ?string
    {
        $workspace = $this->workspace;
        if (! $workspace) {
            return null;
        }

        if ($workspace->custom_domain && $workspace->custom_domain_status === 'active') {
            $scheme = config('services.campaigner.pages_scheme', 'https');

            return rtrim("{$scheme}://{$workspace->custom_domain}", '/').'/'.ltrim($this->slug, '/');
        }

        $subdomain = $workspace->pages_subdomain;
        if (! $subdomain) {
            return null;
        }

        return PagesSubdomain::pageUrl($subdomain, $this->slug);
    }

    /**
     * @return array<string, mixed>
     */
    public function toEditorArray(): array
    {
        return [
            'id' => $this->id,
            'public_id' => $this->public_id,
            'workspace_id' => $this->workspace_id,
            'name' => $this->name,
            'slug' => $this->slug,
            'status' => $this->status,
            'blocks' => $this->blocks ?? [],
            'styles' => $this->styles ?? LandingPageStarters::defaultStyles(),
            'thank_you' => $this->thank_you ?? LandingPageStarters::defaultThankYou(),
            'form_settings' => $this->form_settings ?? LandingPageStarters::defaultFormSettings(),
            'seo' => $this->seo ?? ['title' => $this->name, 'description' => ''],
            'published_at' => $this->published_at?->toIso8601String(),
            'public_url' => $this->publicUrl(),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }

    protected function casts(): array
    {
        return [
            'blocks' => 'array',
            'styles' => 'array',
            'thank_you' => 'array',
            'form_settings' => 'array',
            'seo' => 'array',
            'published_at' => 'datetime',
        ];
    }
}
