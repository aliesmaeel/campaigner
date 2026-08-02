<?php

namespace App\Contracts;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/**
 * A "blast": a single resolved email send (a one-off Campaign or a NewsletterRun).
 *
 * Implementations are Eloquent models exposing the following attributes used by
 * the shared send + tracking pipeline:
 * @property int         $workspace_id
 * @property string      $subject
 * @property string      $from_name
 * @property string      $from_email
 * @property string|null $reply_to
 * @property string|null $content_html
 * @property string      $status
 * @property string      $audience_type
 * @property array|null  $audience_tag_ids
 * @property int|null    $audience_segment_id
 * @property array|null  $audience_rules
 * @property array|null  $audience_emails
 * @property int         $total_recipients
 * @property int         $sent_count
 * @property int         $failed_count
 */
interface Sendable
{
    public function getKey();

    public function getMorphClass();

    public function workspace(): BelongsTo;

    public function sends(): MorphMany;

    public function engagementEvents(): MorphMany;
}
