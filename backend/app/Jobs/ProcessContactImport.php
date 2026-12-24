<?php

namespace App\Jobs;

use App\Models\Contact;
use App\Models\ContactImport;
use App\Models\ContactTag;
use App\Models\User;
use App\Services\ContactNormalizationService;
use App\Services\ContactTaggingService;
use App\Support\AsyncOutcomeNotifier;
use App\Support\ContactIntakeGuard;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class ProcessContactImport implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;
    public int $tries = 1;

    public ContactImport $import;

    public function __construct(ContactImport $import)
    {
        $this->import = $import;
    }

    public function handle(ContactNormalizationService $normalizer, ContactTaggingService $tagging): void
    {
        try {
            $this->import->update([
                'status' => 'processing',
                'started_at' => now(),
            ]);

            $filePath = storage_path('app/public/' . $this->import->file_path);

            if (!file_exists($filePath)) {
                throw new \Exception('Import file not found');
            }

            $fileExtension = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
            $isXlsx = in_array($fileExtension, ['xlsx', 'xls']);

            $headers = $isXlsx
                ? $this->parseXlsxHeaders($filePath)
                : $this->parseCsvHeaders($filePath);

            $fieldMapping = $normalizer->autoDetectHeaderMapping($headers);
            $this->import->update(['field_mapping' => $fieldMapping]);

            $rows = $isXlsx
                ? $this->parseXlsxFile($filePath, count($headers))
                : $this->parseCsvFile($filePath);

            $errors = [];
            $successful = 0;
            $failed = 0;
            $processed = 0;
            $createdInRun = 0;

            $this->import->loadMissing('workspace.owner');
            $owner = $this->import->workspace?->owner;

            $requestedDefaultTagIds = array_values(array_filter(array_map(
                'intval',
                $this->import->default_tag_ids ?? []
            )));
            $defaultTagIds = $requestedDefaultTagIds === []
                ? []
                : ContactTag::query()
                    ->where('workspace_id', $this->import->workspace_id)
                    ->whereIn('id', $requestedDefaultTagIds)
                    ->pluck('id')
                    ->map(fn ($id) => (int) $id)
                    ->all();

            $chunkSize = 100;
            $chunk = [];

            foreach ($rows as $row) {
                if ($this->wasCancelled()) {
                    $this->finishCancelled($processed, $successful, $failed, $errors);

                    return;
                }

                $chunk[] = $row;
                $processed++;

                if (count($chunk) >= $chunkSize) {
                    $result = $this->processChunk(
                        $chunk,
                        $this->import->field_mapping,
                        $normalizer,
                        $tagging,
                        $owner,
                        $createdInRun,
                        $defaultTagIds,
                    );
                    $successful += $result['successful'];
                    $failed += $result['failed'];
                    $createdInRun += $result['created'];
                    $errors = array_merge($errors, $result['errors']);
                    $chunk = [];

                    $this->import->update([
                        'processed_rows' => $processed,
                        'successful_imports' => $successful,
                        'failed_imports' => $failed,
                        'errors' => $errors,
                    ]);
                }
            }

            if ($this->wasCancelled()) {
                if (! empty($chunk)) {
                    // Drop unprocessed remainder when cancelled mid-chunk build.
                    $chunk = [];
                }
                $this->finishCancelled($processed, $successful, $failed, $errors);

                return;
            }

            if (!empty($chunk)) {
                $result = $this->processChunk(
                    $chunk,
                    $this->import->field_mapping,
                    $normalizer,
                    $tagging,
                    $owner,
                    $createdInRun,
                    $defaultTagIds,
                );
                $successful += $result['successful'];
                $failed += $result['failed'];
                $errors = array_merge($errors, $result['errors']);
            }

            if ($this->wasCancelled()) {
                $this->finishCancelled($processed, $successful, $failed, $errors);

                return;
            }

            $this->import->update([
                'status' => 'completed',
                'processed_rows' => $processed,
                'successful_imports' => $successful,
                'failed_imports' => $failed,
                'errors' => $errors,
                'completed_at' => now(),
            ]);

            Storage::disk('public')->delete($this->import->file_path);

            Log::info("Contact import completed", [
                'import_id' => $this->import->id,
                'successful' => $successful,
                'failed' => $failed,
            ]);

            $this->notifyImportOutcome('completed', $successful, $failed);

        } catch (\Exception $e) {
            $this->import->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
                'completed_at' => now(),
            ]);

            Log::error("Contact import failed", [
                'import_id' => $this->import->id,
                'error' => $e->getMessage(),
            ]);

            $this->notifyImportOutcome('failed', 0, 0, $e->getMessage());

            throw $e;
        }
    }

    private function notifyImportOutcome(string $outcome, int $successful, int $failed, ?string $error = null): void
    {
        $workspace = $this->import->workspace;
        if (! $workspace) {
            return;
        }

        $name = e($workspace->name);
        if ($outcome === 'completed') {
            $subject = "Import finished in {$workspace->name}";
            $body = "<p>Your contact import in <strong>{$name}</strong> finished: "
                . "<strong>{$successful}</strong> imported"
                . ($failed > 0 ? ", <strong>{$failed}</strong> failed rows" : '')
                . '.</p>';
        } else {
            $subject = "Import failed in {$workspace->name}";
            $err = e(mb_substr((string) $error, 0, 240));
            $body = "<p>Your contact import in <strong>{$name}</strong> failed.</p>"
                . ($err !== '' ? "<p>{$err}</p>" : '');
        }

        AsyncOutcomeNotifier::notifyWorkspaceOwner(
            $workspace,
            $subject,
            $body,
            'Open contacts',
            AsyncOutcomeNotifier::appUrl("workspaces/{$workspace->id}/contacts"),
        );
    }

    private function wasCancelled(): bool
    {
        $this->import->refresh();

        return $this->import->status === 'failed'
            && $this->import->error_message === 'Import cancelled by user';
    }

    /**
     * @param  list<array<string, mixed>>  $errors
     */
    private function finishCancelled(int $processed, int $successful, int $failed, array $errors): void
    {
        $this->import->update([
            'processed_rows' => $processed,
            'successful_imports' => $successful,
            'failed_imports' => $failed,
            'errors' => $errors,
            'completed_at' => $this->import->completed_at ?? now(),
        ]);

        if ($this->import->file_path && Storage::disk('public')->exists($this->import->file_path)) {
            Storage::disk('public')->delete($this->import->file_path);
        }

        Log::info('Contact import cancelled cooperatively', [
            'import_id' => $this->import->id,
            'processed' => $processed,
            'successful' => $successful,
        ]);
    }

    /**
     * @return array{successful: int, failed: int, created: int, errors: list<array<string, mixed>>}
     */
    private function processChunk(
        array $chunk,
        array $fieldMapping,
        ContactNormalizationService $normalizer,
        ContactTaggingService $tagging,
        ?User $owner,
        int $createdInRun,
        array $defaultTagIds = [],
    ): array {
        $successful = 0;
        $failed = 0;
        $created = 0;
        $errors = [];

        foreach ($chunk as $rowIndex => $row) {
            try {
                $contactData = $normalizer->mapRowToContactData($row, $fieldMapping);
                $tags = $contactData['_tags'] ?? [];
                unset($contactData['_tags']);

                if (empty($contactData['email'])) {
                    throw new \Exception('Email is required');
                }

                if (!filter_var($contactData['email'], FILTER_VALIDATE_EMAIL)) {
                    throw new \Exception('Invalid email format');
                }

                $email = strtolower(trim((string) $contactData['email']));
                $contactData['email'] = $email;

                $existingContact = Contact::where('workspace_id', $this->import->workspace_id)
                    ->where('email', $email)
                    ->first();

                if ($existingContact) {
                    // Never reactivate suppressed addresses via import.
                    unset($contactData['is_active'], $contactData['subscribed_at'], $contactData['unsubscribed_at']);
                    $existingContact->update(array_filter($contactData));
                    $contact = $existingContact;
                    $successful++;
                } else {
                    if (ContactIntakeGuard::isSuppressed($email)) {
                        throw new \Exception(ContactIntakeGuard::blockedMessage(
                            ContactIntakeGuard::suppressionReason($email)
                        ));
                    }

                    if ($owner) {
                        $limitCheck = ContactIntakeGuard::newContactLimitCheck($owner, $createdInRun + $created);
                        if (! $limitCheck['allowed']) {
                            throw new \Exception($limitCheck['message'] ?? 'Contact limit reached');
                        }
                    }

                    $contact = Contact::create(array_merge($contactData, [
                        'workspace_id' => $this->import->workspace_id,
                        'subscribed_at' => now(),
                        'is_active' => true,
                    ]));
                    $created++;
                    $successful++;
                }

                if (! empty($tags)) {
                    $tagging->attachByNames($contact, (int) $this->import->workspace_id, $tags);
                }

                if ($defaultTagIds !== []) {
                    $tagging->attach($contact, $defaultTagIds);
                }

            } catch (\Exception $e) {
                $failed++;
                $errors[] = [
                    'row' => $rowIndex + 1,
                    'email' => $row[$fieldMapping['email'] ?? 0] ?? 'unknown',
                    'error' => $e->getMessage(),
                ];
            }
        }

        return [
            'successful' => $successful,
            'failed' => $failed,
            'created' => $created,
            'errors' => $errors,
        ];
    }

    private function parseCsvHeaders(string $filePath): array
    {
        $handle = fopen($filePath, 'r');
        $headers = fgetcsv($handle) ?: [];
        fclose($handle);
        return $headers;
    }

    private function parseCsvFile(string $filePath): \Generator
    {
        $handle = fopen($filePath, 'r');
        fgetcsv($handle); // skip header row
        while (($row = fgetcsv($handle)) !== false) {
            yield $row;
        }
        fclose($handle);
    }

    private function parseXlsxHeaders(string $filePath): array
    {
        $filter = new class implements \PhpOffice\PhpSpreadsheet\Reader\IReadFilter {
            public function readCell($col, $row, $worksheetName = ''): bool {
                return $row === 1;
            }
        };

        $reader = \PhpOffice\PhpSpreadsheet\IOFactory::createReaderForFile($filePath);
        $reader->setReadDataOnly(true);
        $reader->setReadFilter($filter);
        $spreadsheet = $reader->load($filePath);
        $worksheet = $spreadsheet->getActiveSheet();
        $highestColumnIndex = \PhpOffice\PhpSpreadsheet\Cell\Coordinate::columnIndexFromString(
            $worksheet->getHighestColumn()
        );
        $headers = [];
        for ($col = 1; $col <= $highestColumnIndex; $col++) {
            $letter = \PhpOffice\PhpSpreadsheet\Cell\Coordinate::stringFromColumnIndex($col);
            $headers[] = (string)($worksheet->getCell($letter . '1')->getValue() ?? '');
        }
        $spreadsheet->disconnectWorksheets();
        unset($spreadsheet);
        return $headers;
    }

    /**
     * Stream XLSX rows in chunks of 500 to avoid loading the full file into memory.
     */
    private function parseXlsxFile(string $filePath, int $colCount): \Generator
    {
        $totalRows = $this->getXlsxRowCount($filePath);
        if ($totalRows === 0) return;

        $ioChunkSize = 500;

        for ($startRow = 2; $startRow <= $totalRows + 1; $startRow += $ioChunkSize) {
            $endRow = min($startRow + $ioChunkSize - 1, $totalRows + 1);

            $filter = new class($startRow, $endRow) implements \PhpOffice\PhpSpreadsheet\Reader\IReadFilter {
                private int $start;
                private int $end;
                public function __construct(int $start, int $end) {
                    $this->start = $start;
                    $this->end = $end;
                }
                public function readCell($col, $row, $worksheetName = ''): bool {
                    return $row >= $this->start && $row <= $this->end;
                }
            };

            $reader = \PhpOffice\PhpSpreadsheet\IOFactory::createReaderForFile($filePath);
            $reader->setReadFilter($filter);
            $spreadsheet = $reader->load($filePath);
            $worksheet = $spreadsheet->getActiveSheet();

            for ($row = $startRow; $row <= $endRow; $row++) {
                $rowData = [];
                $hasData = false;
                for ($col = 1; $col <= $colCount; $col++) {
                    $letter = \PhpOffice\PhpSpreadsheet\Cell\Coordinate::stringFromColumnIndex($col);
                    $cell = $worksheet->getCell($letter . $row);
                    $val  = $cell->getValue();

                    if ($val === null || $val === '') {
                        $hyperlink = $cell->getHyperlink();
                        if ($hyperlink && $hyperlink->getUrl()) {
                            $url = $hyperlink->getUrl();
                            $val = str_starts_with($url, 'mailto:') ? substr($url, 7) : $url;
                        }
                    }

                    $str = $val !== null ? (string)$val : '';
                    if ($str !== '') $hasData = true;
                    $rowData[] = $str;
                }
                if ($hasData) yield $rowData;
            }

            $spreadsheet->disconnectWorksheets();
            unset($spreadsheet);
            gc_collect_cycles();
        }
    }

    private function getXlsxRowCount(string $filePath): int
    {
        try {
            $zip = new \ZipArchive();
            if ($zip->open($filePath) !== true) return $this->getXlsxRowCountFallback($filePath);

            $content = null;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                if (preg_match('#^xl/worksheets/sheet\d+\.xml$#', $zip->getNameIndex($i))) {
                    $content = $zip->getFromIndex($i);
                    break;
                }
            }
            $zip->close();

            if (!$content) return $this->getXlsxRowCountFallback($filePath);

            if (preg_match('/<dimension[^>]+ref="[A-Za-z]+\d+:[A-Za-z]+(\d+)"/i', $content, $m)) {
                return max(0, (int)$m[1] - 1);
            }
            return max(0, substr_count($content, '<row ') - 1);
        } catch (\Exception $e) {
            return $this->getXlsxRowCountFallback($filePath);
        }
    }

    private function getXlsxRowCountFallback(string $filePath): int
    {
        try {
            // Read only column A to get row count with minimal memory usage
            $filter = new class implements \PhpOffice\PhpSpreadsheet\Reader\IReadFilter {
                public function readCell($col, $row, $worksheetName = ''): bool {
                    return $col === 'A';
                }
            };
            $reader = \PhpOffice\PhpSpreadsheet\IOFactory::createReaderForFile($filePath);
            $reader->setReadDataOnly(true);
            $reader->setReadFilter($filter);
            $spreadsheet = $reader->load($filePath);
            $count = $spreadsheet->getActiveSheet()->getHighestRow();
            $spreadsheet->disconnectWorksheets();
            unset($spreadsheet);
            return max(0, $count - 1);
        } catch (\Exception $e) {
            return 0;
        }
    }
}
