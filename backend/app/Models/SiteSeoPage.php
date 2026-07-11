<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SiteSeoPage extends Model
{
    protected $fillable = [
        'path',
        'title',
        'description',
        'keywords',
        'og_image_path',
        'noindex',
    ];

    protected $casts = [
        'noindex' => 'boolean',
    ];

    public static function normalizePath(string $path): string
    {
        $path = trim($path);
        if ($path === '' || $path === '/') {
            return '/';
        }

        return '/' . ltrim($path, '/');
    }
}
