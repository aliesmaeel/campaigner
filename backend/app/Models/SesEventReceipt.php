<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SesEventReceipt extends Model
{
    protected $fillable = [
        'receipt_key',
        'event_type',
        'ses_message_id',
    ];
}
