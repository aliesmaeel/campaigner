<?php

namespace App\Services;

use App\Models\User;
use Aws\Exception\AwsException;
use Aws\Ses\SesClient;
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

    private function ensureSnsDestination(SesClient $client, string $name): void
    {
        $topicArn = config('services.ses.sns_topic_arn');
        if (empty($topicArn)) {
            Log::warning('SES_SNS_TOPIC_ARN not set; skipping event destination', ['config_set' => $name]);
            return;
        }

        try {
            $existing = $client->describeConfigurationSet([
                'ConfigurationSetName' => $name,
                'ConfigurationSetAttributeNames' => ['eventDestinations'],
            ]);
            foreach ($existing['EventDestinations'] ?? [] as $dest) {
                if (($dest['Name'] ?? '') === 'campaigner-sns') {
                    return;
                }
            }
        } catch (AwsException $e) {
            Log::warning('SES describe event destinations failed', [
                'name'  => $name,
                'error' => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }

        try {
            $client->createConfigurationSetEventDestination([
                'ConfigurationSetName' => $name,
                'EventDestination'     => [
                    'Name'               => 'campaigner-sns',
                    'Enabled'            => true,
                    'MatchingEventTypes' => ['send', 'delivery', 'bounce', 'complaint', 'reject'],
                    'SNSDestination'     => ['TopicARN' => $topicArn],
                ],
            ]);
            Log::info('SES SNS event destination created', ['config_set' => $name]);
        } catch (AwsException $e) {
            if ($e->getAwsErrorCode() === 'EventDestinationAlreadyExists') {
                return;
            }
            Log::warning('SES event destination create failed', [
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
}
