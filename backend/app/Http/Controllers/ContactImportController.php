<?php

namespace App\Http\Controllers;

use App\Models\ContactImport;
use App\Models\Workspace;
use App\Jobs\ProcessContactImport;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ContactImportController extends Controller
{
    /**
     * Display a listing of imports for a workspace.
     */
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'imports.read');

        $imports = $workspace->contactImports()
            ->with('user')
            ->orderBy('created_at', 'desc')
            ->paginate($request->get('per_page', 25));

        return response()->json($imports);
    }

    /**
     * Upload and initiate a CSV import.
     */
    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'imports.write');

        $validator = Validator::make($request->all(), [
            'file' => 'required|file|mimes:csv,txt,xlsx,xls|max:51200',
            'tag_ids' => 'nullable|array',
            'tag_ids.*' => 'integer',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        $tagIds = array_values(array_unique(array_map('intval', (array) $request->input('tag_ids', []))));
        $tagIds = array_values(array_filter($tagIds, fn (int $id) => $id > 0));

        if ($tagIds !== []) {
            $validTagIds = $workspace->contactTags()
                ->whereIn('id', $tagIds)
                ->pluck('id')
                ->map(fn ($id) => (int) $id)
                ->all();

            if (count($validTagIds) !== count($tagIds)) {
                return response()->json([
                    'message' => 'Validation failed',
                    'errors' => ['tag_ids' => ['One or more tags were not found in this workspace.']],
                ], 422);
            }

            $tagIds = $validTagIds;
        }

        // Store the uploaded file
        $file = $request->file('file');
        $filename = Str::uuid() . '.' . $file->getClientOriginalExtension();
        $path = $file->storeAs('contact-imports', $filename, 'public');

        // Count total rows (excluding header)
        $ext = strtolower($file->getClientOriginalExtension());
        $totalRows = in_array($ext, ['xlsx', 'xls'])
            ? $this->countXlsxRows(storage_path('app/public/' . $path))
            : $this->countCsvRows(storage_path('app/public/' . $path));

        if ($totalRows > 75000) {
            Storage::disk('public')->delete($path);
            return response()->json([
                'message' => "This file contains {$totalRows} rows. The maximum allowed is 75,000 rows per import. Please split it into smaller files.",
            ], 422);
        }

        // Create import record — field_mapping left empty; job will auto-detect from file headers
        $import = $workspace->contactImports()->create([
            'user_id' => auth()->id(),
            'filename' => $filename,
            'original_filename' => $file->getClientOriginalName(),
            'file_path' => $path,
            'status' => 'pending',
            'total_rows' => $totalRows,
            'field_mapping' => [],
            'default_tag_ids' => $tagIds === [] ? null : $tagIds,
        ]);

        // Dispatch the import job
        ProcessContactImport::dispatch($import);

        return response()->json([
            'message' => 'Import initiated successfully',
            'import' => $import
        ], 201);
    }

    /**
     * Display the specified import.
     */
    public function show(Workspace $workspace, ContactImport $import): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'imports.read');

        if ($import->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Import not found'], 404);
        }

        return response()->json($import->load('user'));
    }

    /**
     * Cancel a pending import.
     */
    public function cancel(Workspace $workspace, ContactImport $import): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'imports.delete');

        if ($import->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Import not found'], 404);
        }

        if (!in_array($import->status, ['pending', 'processing'])) {
            return response()->json([
                'message' => 'Only pending or processing imports can be cancelled'
            ], 422);
        }

        // Delete the file
        if (Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }

        $import->update([
            'status' => 'failed',
            'error_message' => 'Import cancelled by user',
            'completed_at' => now(),
        ]);

        return response()->json([
            'message' => 'Import cancelled successfully'
        ]);
    }

    /**
     * Delete an import and its file.
     */
    public function destroy(Workspace $workspace, ContactImport $import): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'imports.delete');

        if ($import->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Import not found'], 404);
        }

        // Delete the file
        if (Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }

        $import->delete();

        return response()->json([
            'message' => 'Import deleted successfully'
        ]);
    }

    private function countCsvRows(string $filePath): int
    {
        $handle = fopen($filePath, 'r');
        $count = 0;
        while (fgets($handle) !== false) { $count++; }
        fclose($handle);
        return max(0, $count - 1);
    }

    private function countXlsxRows(string $filePath): int
    {
        try {
            $zip = new \ZipArchive();
            if ($zip->open($filePath) !== true) return 0;
            $content = null;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                if (preg_match('#^xl/worksheets/sheet\d+\.xml$#', $zip->getNameIndex($i))) {
                    $content = $zip->getFromIndex($i);
                    break;
                }
            }
            $zip->close();
            if (!$content) return 0;
            // Prefer the <dimension> element (e.g. ref="A1:J10001")
            if (preg_match('/<dimension[^>]+ref="[A-Za-z]+\d+:[A-Za-z]+(\d+)"/i', $content, $m)) {
                return max(0, (int)$m[1] - 1);
            }
            return max(0, substr_count($content, '<row ') - 1);
        } catch (\Exception $e) {
            return 0;
        }
    }
}