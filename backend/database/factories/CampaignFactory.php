<?php

namespace Database\Factories;

use App\Models\Campaign;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Campaign>
 */
class CampaignFactory extends Factory
{
    protected $model = Campaign::class;

    public function definition(): array
    {
        return [
            'workspace_id' => Workspace::factory(),
            'user_id' => User::factory(),
            'is_test' => false,
            'name' => fake()->sentence(3),
            'subject' => fake()->sentence(4),
            'from_name' => 'Sender',
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hello {{name}}</p>',
            'status' => 'draft',
            'audience_type' => 'all',
            'total_recipients' => 0,
            'sent_count' => 0,
            'failed_count' => 0,
        ];
    }

    public function readyToSend(): static
    {
        return $this->state(fn () => [
            'status' => 'draft',
            'content_html' => '<p>Ready to send</p>',
            'from_email' => 'noreply@example.com',
        ]);
    }
}
