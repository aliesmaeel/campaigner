<?php

namespace App\Jobs;

use App\Models\Contact;
use App\Models\ContactImport;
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

    public function handle(): void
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

            $fieldMapping = $this->autoDetectMapping($headers);
            $this->import->update(['field_mapping' => $fieldMapping]);

            $rows = $isXlsx
                ? $this->parseXlsxFile($filePath, count($headers))
                : $this->parseCsvFile($filePath);

            $errors = [];
            $successful = 0;
            $failed = 0;
            $processed = 0;

            $chunkSize = 100;
            $chunk = [];

            foreach ($rows as $row) {
                $chunk[] = $row;
                $processed++;

                if (count($chunk) >= $chunkSize) {
                    $result = $this->processChunk($chunk, $this->import->field_mapping);
                    $successful += $result['successful'];
                    $failed += $result['failed'];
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

            if (!empty($chunk)) {
                $result = $this->processChunk($chunk, $this->import->field_mapping);
                $successful += $result['successful'];
                $failed += $result['failed'];
                $errors = array_merge($errors, $result['errors']);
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

            throw $e;
        }
    }

    private function processChunk(array $chunk, array $fieldMapping): array
    {
        $successful = 0;
        $failed = 0;
        $errors = [];

        foreach ($chunk as $rowIndex => $row) {
            try {
                $contactData = $this->mapRowToContactData($row, $fieldMapping);

                if (empty($contactData['email'])) {
                    throw new \Exception('Email is required');
                }

                if (!filter_var($contactData['email'], FILTER_VALIDATE_EMAIL)) {
                    throw new \Exception('Invalid email format');
                }

                $existingContact = Contact::where('workspace_id', $this->import->workspace_id)
                    ->where('email', $contactData['email'])
                    ->first();

                if ($existingContact) {
                    $existingContact->update(array_filter($contactData));
                    $successful++;
                } else {
                    Contact::create(array_merge($contactData, [
                        'workspace_id' => $this->import->workspace_id,
                        'subscribed_at' => now(),
                        'is_active' => true,
                    ]));
                    $successful++;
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

        return ['successful' => $successful, 'failed' => $failed, 'errors' => $errors];
    }

    private function mapRowToContactData(array $row, array $fieldMapping): array
    {
        $data = [];
        $customFields = [];

        foreach ($fieldMapping as $field => $columnIndex) {
            if (!isset($row[$columnIndex]) || trim((string)$row[$columnIndex]) === '') {
                continue;
            }
            $value = trim((string)$row[$columnIndex]);

            if (str_starts_with($field, 'custom:')) {
                $customFields[substr($field, 7)] = $value;
            } else {
                switch ($field) {
                    case 'full_name':
                        $parts = preg_split('/\s+/', $value, 2);
                        if (!isset($data['first_name'])) $data['first_name'] = $parts[0];
                        if (!isset($data['last_name']))  $data['last_name']  = $parts[1] ?? '';
                        break;
                    case 'date_of_birth':
                        $parsed = strtotime($value);
                        if ($parsed) $data[$field] = date('Y-m-d', $parsed);
                        break;
                    case 'phone':
                        $data[$field] = preg_replace('/[^\d+\-\s\(\)]/', '', $value);
                        break;
                    default:
                        $data[$field] = $value;
                }
            }
        }

        if (!empty($customFields)) {
            $data['custom_fields'] = $customFields;
        }

        return $data;
    }

    private function autoDetectMapping(array $headers): array
    {
        $knownFields = [
            'email'         => ['email', 'e-mail', 'email address', 'emailaddress', 'mail'],
            'full_name'     => ['name', 'full name', 'fullname', 'full_name', 'contact name', 'client name', 'customer name'],
            'first_name'    => ['first name', 'firstname', 'first_name', 'given name', 'forename'],
            'last_name'     => ['last name', 'lastname', 'last_name', 'surname', 'family name'],
            'phone'         => ['phone', 'mobile', 'phone mobile', 'mobile number', 'phone number', 'tel', 'telephone', 'cell'],
            'date_of_birth' => ['date of birth', 'dob', 'birthday', 'birth date'],
            'notes'         => ['notes', 'note', 'comments', 'comment', 'description', 'remarks'],
        ];

        $mapping = [];
        foreach ($headers as $index => $header) {
            $normalized = strtolower(trim((string)$header));
            $matched = false;
            foreach ($knownFields as $field => $aliases) {
                if (in_array($normalized, $aliases) && !array_key_exists($field, $mapping)) {
                    $mapping[$field] = $index;
                    $matched = true;
                    break;
                }
            }
            if (!$matched && $normalized !== '') {
                $mapping['custom:' . trim((string)$header)] = $index;
            }
        }

        return $mapping;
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
