# Production: stop Campaign 22 and delete it

UI/API delete is blocked while `status === 'sending'`. Kill any job first, set draft, then delete.

SSH to production (`.../campaigner/backend`):

## 1. Confirm state

```bash
php artisan tinker --execute="
\$c = App\Models\Campaign::find(22);
echo json_encode(['status'=>\$c?->status,'sent'=>\$c?->sent_count,'total'=>\$c?->total_recipients], JSON_PRETTY_PRINT);
"
php artisan horizon:status
```

## 2. Stop job

- Horizon UI: delete any `SendBlast` tagged `App\Models\Campaign:22` (pending/reserved).
- If a worker is reserved on it: `php artisan horizon:terminate` (ensure process manager restarts Horizon).
- Avoid `queue:clear` unless you accept clearing other pending jobs on `default`.

## 3. Unlock delete

```bash
php artisan tinker --execute="
\$c = App\Models\Campaign::find(22);
if (!\$c) { echo 'gone'; return; }
\$c->update(['status' => 'draft']);
echo 'status=draft — deletable from UI';
"
```

Delete from the app UI, or:

```bash
php artisan tinker --execute="
\$c = App\Models\Campaign::find(22);
\$c?->sends()->delete();
\$c?->delete();
echo 'deleted';
"
```

~16k recipients may already have received mail; SES delivery cannot be undone. Deleting removes app report history.

## 4. Do not re-send or relaunch Campaign 22
