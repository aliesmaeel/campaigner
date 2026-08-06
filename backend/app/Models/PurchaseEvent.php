<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PurchaseEvent extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'contact_id',
        'email',
        'amount_cents',
        'currency',
        'order_id',
        'occurred_at',
        'source',
        'workspace_api_key_id',
        'attributed_campaign_id',
        'attributed_click_event_id',
        'raw_data',
    ];

    protected $casts = [
        'amount_cents' => 'integer',
        'occurred_at'  => 'datetime',
        'raw_data'     => 'array',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function apiKey(): BelongsTo
    {
        return $this->belongsTo(WorkspaceApiKey::class, 'workspace_api_key_id');
    }

    public function attributedCampaign(): BelongsTo
    {
        return $this->belongsTo(Campaign::class, 'attributed_campaign_id');
    }

    public function attributedClickEvent(): BelongsTo
    {
        return $this->belongsTo(EmailEngagementEvent::class, 'attributed_click_event_id');
    }
}
