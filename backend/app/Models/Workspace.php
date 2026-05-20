<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Workspace extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'owner_id',
        'logo_url',
        'ses_sender_email',
        'ses_sender_name',
        'ses_domain',
        'ses_verified',
    ];

    public function owner()
    {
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

    public function contactTags()
    {
        return $this->hasMany(ContactTag::class);
    }

    public function campaigns()
    {
        return $this->hasMany(Campaign::class);
    }

    public function emailTemplates()
    {
        return $this->hasMany(EmailTemplate::class);
    }
}
