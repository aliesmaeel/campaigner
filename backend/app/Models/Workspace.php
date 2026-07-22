<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use App\Support\DemoContext;
use Illuminate\Database\Eloquent\Model;

class Workspace extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'name',
        'slug',
        'pages_subdomain',
        'owner_id',
        'logo_url',
        'is_demo',
        'require_gdpr_consent',
        'gdpr_consent_text',
        'privacy_policy_url',
    ];

    public function owner()
    {
        if (app(DemoContext::class)->isActive()) {
            return $this->belongsTo(User::class, 'owner_id')->setModel(
                (new User())->setConnection(app(DemoContext::class)->connection())
            );
        }

        return $this->belongsTo(User::class, 'owner_id');
    }

    public function users()
    {
        return $this->belongsToMany(User::class, 'workspace_users');
    }

    public function workspaceUsers()
    {
        return $this->hasMany(WorkspaceUser::class);
    }

    public function invitations()
    {
        return $this->hasMany(WorkspaceInvitation::class);
    }

    public function contacts()
    {
        return $this->hasMany(Contact::class);
    }

    public function contactImports()
    {
        return $this->hasMany(ContactImport::class);
    }

    public function contactDivides()
    {
        return $this->hasMany(ContactDivide::class);
    }

    public function contactTags()
    {
        return $this->hasMany(ContactTag::class);
    }

    public function segments()
    {
        return $this->hasMany(Segment::class);
    }

    public function campaigns()
    {
        return $this->hasMany(Campaign::class);
    }

    public function newsletters()
    {
        return $this->hasMany(Newsletter::class);
    }

    public function emailTemplates()
    {
        return $this->hasMany(EmailTemplate::class);
    }

    public function apiKeys()
    {
        return $this->hasMany(WorkspaceApiKey::class);
    }

    public function formSubmissions()
    {
        return $this->hasMany(FormSubmission::class);
    }

    public function landingPages()
    {
        return $this->hasMany(LandingPage::class);
    }

    public function retentionPolicies()
    {
        return $this->hasMany(GdprRetentionPolicy::class);
    }

    public function privacyPolicies()
    {
        return $this->hasMany(WorkspacePrivacyPolicy::class);
    }

    protected function casts(): array
    {
        return [
            'is_demo' => 'boolean',
            'require_gdpr_consent' => 'boolean',
        ];
    }
}
