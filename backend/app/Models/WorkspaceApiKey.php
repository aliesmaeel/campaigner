<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class WorkspaceApiKey extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'name',
        'key_hash',
        'key_prefix',
        'rate_limit_daily',
        'rate_limit_hourly',
        'bypass_rate_limiting',
        'whitelisted_ips',
        'field_mapping',
        'submission_tag_ids',
        'lifecycle_from_name',
        'lifecycle_from_email',
        'lifecycle_reply_to',
        'is_active',
        'last_used_at',
    ];

    protected $casts = [
        'whitelisted_ips' => 'array',
        'field_mapping' => 'array',
        'submission_tag_ids' => 'array',
        'bypass_rate_limiting' => 'boolean',
        'is_active' => 'boolean',
        'last_used_at' => 'datetime',
    ];

    protected $hidden = [
        'key_hash',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function formSubmissions(): HasMany
    {
        return $this->hasMany(FormSubmission::class);
    }

    public function lifecycleSteps(): HasMany
    {
        return $this->hasMany(FormLifecycleStep::class)->orderBy('position');
    }

    public function lifecycleEnrollments(): HasMany
    {
        return $this->hasMany(FormLifecycleEnrollment::class);
    }

    /**
     * @return array{model: self, plain_key: string}
     */
    public static function generate(Workspace $workspace, string $name, array $attributes = []): array
    {
        $plainKey = 'pk_live_' . Str::random(40);

        $model = self::create(array_merge([
            'workspace_id' => $workspace->id,
            'name' => $name,
            'key_hash' => hash('sha256', $plainKey),
            'key_prefix' => substr($plainKey, 0, 12),
        ], $attributes));

        return ['model' => $model, 'plain_key' => $plainKey];
    }

    public static function findByPlainKey(string $plainKey): ?self
    {
        return self::where('key_hash', hash('sha256', $plainKey))
            ->where('is_active', true)
            ->first();
    }
}
