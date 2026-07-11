<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SiteSeoGlobal extends Model
{
    protected $fillable = [
        'default_description',
        'default_keywords',
        'default_og_image_path',
        'default_robots',
    ];

    public static function current(): self
    {
        return static::query()->firstOrCreate(
            ['id' => 1],
            ['default_robots' => 'index, follow']
        );
    }
}
