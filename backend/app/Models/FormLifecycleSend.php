<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FormLifecycleSend extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'form_lifecycle_enrollment_id',
        'form_lifecycle_step_id',
        'contact_id',
        'email',
        'status',
        'ses_message_id',
        'error',
        'scheduled_for',
        'sent_at',
    ];

    protected $casts = [
        'scheduled_for' => 'datetime',
        'sent_at' => 'datetime',
    ];

    public function enrollment(): BelongsTo
    {
        return $this->belongsTo(FormLifecycleEnrollment::class, 'form_lifecycle_enrollment_id');
    }

    public function step(): BelongsTo
    {
        return $this->belongsTo(FormLifecycleStep::class, 'form_lifecycle_step_id');
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }
}
