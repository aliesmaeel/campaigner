<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SiteContactMessage extends Model
{
    protected $fillable = [
        'name',
        'email',
        'message',
        'ip_address',
        'read_at',
    ];

    protected $casts = [
        'read_at' => 'datetime',
    ];

    protected $appends = [
        'is_read',
    ];

    public function getIsReadAttribute(): bool
    {
        return $this->read_at !== null;
    }
}
