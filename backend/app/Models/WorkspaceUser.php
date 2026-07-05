<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use App\Support\DemoContext;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WorkspaceUser extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'user_id',
        'workspace_id',
        'role',
        'permissions',
        'invited_at',
        'joined_at',
    ];

    protected $casts = [
        'permissions' => 'array',
        'invited_at' => 'datetime',
        'joined_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        if (app(DemoContext::class)->isActive()) {
            return $this->belongsTo(User::class)->setModel(
                (new User())->setConnection(app(DemoContext::class)->connection())
            );
        }

        return $this->belongsTo(User::class);
    }

    public function workspace()
    {
        return $this->belongsTo(Workspace::class);
    }

    public function effectivePermissions(): array
    {
        return Permissions::effective($this->role, $this->permissions);
    }

    public function can(string $permission): bool
    {
        return in_array($permission, $this->effectivePermissions(), true);
    }
}
