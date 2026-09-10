<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\EmailSuppression;
use Aws\SesV2\SesV2Client;

/**
 * Mirrors the SES account-level suppression list into email_suppressions.
 *
 * SES silently drops sends to addresses on that list (bounce sub-type
 * OnAccountSuppressionList). Importing them lets audience queries skip those
 * contacts before sending instead of counting them as bounces afterwards.
 */
class SesSuppressionSyncService
{
    public const SUB_TYPE = 'SesAccountSuppressionList';

    private const CHUNK = 500;

    public function __construct(private ?SesV2Client $client = null) {}

    /**
     * @return array{ses_total: int, imported: int, contacts_deactivated: int}
     */
    public function sync(bool $dryRun = false): array
    {
        $destinations = $this->fetchAll();
        $imported = 0;
        $deactivated = 0;

        foreach (array_chunk(array_keys($destinations), self::CHUNK) as $chunk) {
            // Leave rows we already block alone so webhook bounce details are kept.
            $alreadySuppressed = EmailSuppression::query()
                ->active()
                ->whereIn('email', $chunk)
                ->pluck('email')
                ->map(fn ($email) => EmailSuppression::normalizeEmail($email))
                ->flip();

            $missing = array_values(array_filter($chunk, fn ($email) => ! isset($alreadySuppressed[$email])));
            if ($missing === []) {
                continue;
            }

            $contacts = Contact::query()->whereIn('email', $missing)->where('is_active', true);

            if ($dryRun) {
                $deactivated += $contacts->count();
            } else {
                foreach ($missing as $email) {
                    $destination = $destinations[$email];
                    EmailSuppression::suppress(
                        $email,
                        $destination['reason'] === 'COMPLAINT'
                            ? EmailSuppression::REASON_COMPLAINT
                            : EmailSuppression::REASON_HARD_BOUNCE,
                        self::SUB_TYPE,
                        'Imported from the SES account-level suppression list'
                            . ($destination['updated_at'] ? " (added {$destination['updated_at']})." : '.'),
                    );
                }
                $deactivated += $contacts->update(['is_active' => false]);
            }

            $imported += count($missing);
        }

        return [
            'ses_total' => count($destinations),
            'imported' => $imported,
            'contacts_deactivated' => $deactivated,
        ];
    }

    /**
     * @return array<string, array{reason: string, updated_at: ?string}> keyed by normalized email
     */
    private function fetchAll(): array
    {
        $client = $this->client();
        $destinations = [];
        $nextToken = null;

        do {
            $page = $client->listSuppressedDestinations(array_filter([
                'PageSize' => 1000,
                'NextToken' => $nextToken,
            ]));

            foreach ($page['SuppressedDestinationSummaries'] ?? [] as $summary) {
                // SES keeps the original casing; our table stores lowercase.
                $email = EmailSuppression::normalizeEmail((string) ($summary['EmailAddress'] ?? ''));
                if ($email === '') {
                    continue;
                }

                $updatedAt = $summary['LastUpdateTime'] ?? null;
                $destinations[$email] = [
                    'reason' => (string) ($summary['Reason'] ?? 'BOUNCE'),
                    'updated_at' => $updatedAt instanceof \DateTimeInterface ? $updatedAt->format('Y-m-d') : null,
                ];
            }

            $nextToken = $page['NextToken'] ?? null;
        } while ($nextToken);

        return $destinations;
    }

    private function client(): SesV2Client
    {
        if ($this->client) {
            return $this->client;
        }

        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException(
                'AWS credentials are not configured. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in .env.'
            );
        }

        return $this->client = new SesV2Client([
            'version'     => 'latest',
            'region'      => config('services.ses.region', 'us-east-1'),
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }
}
