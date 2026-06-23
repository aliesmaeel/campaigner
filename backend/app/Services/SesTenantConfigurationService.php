<?php

namespace App\Services;

use App\Models\User;
use Aws\Exception\AwsException;
use Aws\Ses\SesClient;
use Aws\SesV2\SesV2Client;
use Illuminate\Support\Facades\Log;

class SesTenantConfigurationService
{
    public function configurationSetName(User $user): string
    {
        $prefix = config('services.ses.config_set_prefix', 'campaigner-user');

        return $prefix . '-' . $user->id;
    }

    /**
     * Idempotently create SES configuration set + SNS destination for a tenant.
     */
    public function provisionForUser(User $user): string
    {
        $name = $this->configurationSetName($user);
        $client = $this->client();

        $this->ensureConfigurationSet($client, $name);
        $this->ensureReputationMetrics($client, $name);
        $this->ensureTrackingOptions($client, $name, $user);
        $this->ensureSnsDestination($client, $name);

        if ($user->ses_configuration_set !== $name) {
            $user->update(['ses_configuration_set' => $name]);
        }

        return $name;
    }

    private function ensureConfigurationSet(SesClient $client, string $name): void
    {
        try {
            $client->describeConfigurationSet(['ConfigurationSetName' => $name]);
            return;
        } catch (AwsException $e) {
            if ($e->getAwsErrorCode() !== 'ConfigurationSetDoesNotExist') {
                throw $e;
            }
        }

        $client->createConfigurationSet([
            'ConfigurationSet' => ['Name' => $name],
        ]);

        Log::info('SES configuration set created', ['name' => $name]);
    }

    private function ensureReputationMetrics(SesClient $client, string $name): void
    {
        try {
            $client->updateConfigurationSetReputationMetricsEnabled([
                'ConfigurationSetName' => $name,
                'Enabled'            => true,
            ]);
        } catch (AwsException $e) {
            Log::warning('SES reputation metrics enable failed', [
                'name'  => $name,
                'error' => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }
    }

    /** @return list<string> */
    private function snsEventTypes(): array
    {
        return ['send', 'delivery', 'bounce', 'complaint', 'reject', 'open', 'click'];
    }

    private function ensureTrackingOptions(SesClient $client, string $name, User $user): void
    {
        unset($client, $user);

        // Default: SES awstrack.me redirect domain. Custom domains need dedicated
        // click-tracking DNS in SES — the sending domain (e.g. sophion.co.uk) serves the app.
        $trackingOptions = [];
        $customDomain = config('services.ses.click_tracking_domain');
        if (!empty($customDomain)) {
            $trackingOptions['CustomRedirectDomain'] = $customDomain;
        }

        try {
            $this->v2Client()->putConfigurationSetTrackingOptions([
                'ConfigurationSetName' => $name,
                'TrackingOptions'      => $trackingOptions,
            ]);
            Log::info('SES tracking options set', [
                'config_set' => $name,
                'domain'     => $customDomain ?: 'awstrack.me (default)',
            ]);
        } catch (AwsException $e) {
            Log::warning('SES tracking options update failed', [
                'name'  => $name,
                'error' => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }
    }

    private function ensureSnsDestination(SesClient $client, string $name): void
    {
        $topicArn = config('services.ses.sns_topic_arn');
        if (empty($topicArn)) {
            Log::warning('SES_SNS_TOPIC_ARN not set; skipping event destination', ['config_set' => $name]);
            return;
        }

        $eventTypes = $this->snsEventTypes();
        $destination = [
            'Name'               => 'campaigner-sns',
            'Enabled'            => true,
            'MatchingEventTypes' => $eventTypes,
            'SNSDestination'     => ['TopicARN' => $topicArn],
        ];

        $hasDestination = false;
        $needsUpdate    = false;

        try {
            $existing = $client->describeConfigurationSet([
                'ConfigurationSetName' => $name,
                'ConfigurationSetAttributeNames' => ['eventDestinations'],
            ]);
            foreach ($existing['EventDestinations'] ?? [] as $dest) {
                if (($dest['Name'] ?? '') !== 'campaigner-sns') {
                    continue;
                }
                $hasDestination = true;
                $current        = $dest['MatchingEventTypes'] ?? [];
                $needsUpdate    = count(array_diff($eventTypes, $current)) > 0;
                break;
            }
        } catch (AwsException $e) {
            Log::warning('SES describe event destinations failed', [
                'name'  => $name,
                'error' => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }

        if ($hasDestination && !$needsUpdate) {
            return;
        }

        try {
            if ($hasDestination) {
                $client->updateConfigurationSetEventDestination([
                    'ConfigurationSetName' => $name,
                    'EventDestination'     => $destination,
                ]);
                Log::info('SES SNS event destination updated', ['config_set' => $name, 'event_types' => $eventTypes]);
                return;
            }

            $client->createConfigurationSetEventDestination([
                'ConfigurationSetName' => $name,
                'EventDestination'     => $destination,
            ]);
            Log::info('SES SNS event destination created', ['config_set' => $name, 'event_types' => $eventTypes]);
        } catch (AwsException $e) {
            if ($e->getAwsErrorCode() === 'EventDestinationAlreadyExists') {
                return;
            }
            Log::warning('SES event destination create/update failed', [
                'name'  => $name,
                'error' => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }
    }

    private function client(): SesClient
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');
        $region = config('services.ses.region', 'us-east-1');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException(
                'AWS credentials are not configured. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in .env.'
            );
        }

        return new SesClient([
            'version'     => 'latest',
            'region'      => $region,
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }

    private function v2Client(): SesV2Client
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');
        $region = config('services.ses.region', 'us-east-1');

        return new SesV2Client([
            'version'     => 'latest',
            'region'      => $region,
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }
}
