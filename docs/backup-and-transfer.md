# Backup And Site Transfer

This guide covers the framework-owned backup management APIs and the initial site-transfer bundle workflow.

## Admin Backup API

Authorized operators now have a dedicated system backup API surface under `/api/system/admin/backups`.

- `GET /api/system/admin/backups`
  Returns grouped backup metadata with stable ids for system, plugin, theme, and database backups.
- `POST /api/system/admin/backups/system`
  Creates a new full system snapshot using the shared core backup service.
- `GET /api/system/admin/backups/:id/download`
  Streams a selected backup archive after `system:backup:view` validation.
- `DELETE /api/system/admin/backups/:id`
  Deletes a managed backup archive beneath `backups/` after `system:backup:manage` validation.
- `POST /api/system/admin/backups/:id/restore/preview`
  Validates the backup id and target kind and returns the required confirmation challenge.
- `POST /api/system/admin/backups/:id/restore/execute`
  Revalidates the target, checks the typed confirmation text, creates a safety snapshot, and performs the restore.

Restore targets are constrained to `system`, `plugin:<slug>`, and `theme:<slug>`. Raw destination paths are never accepted from the client.

Compatibility is strict:

- System backups restore only to `system`.
- Plugin backups restore only to `plugin:<same-slug>`.
- Theme backups restore only to `theme:<same-slug>`.

## Deleted Accounts After A Restore

A backup taken before an account was deleted still holds it. Every erasure (a self-delete, or a data
subject request) is therefore also written to `data/erasure-ledger.jsonl`: ids, dates and strategy names
only. It is a file outside the database, so restoring a database does not take it back in time.

After restoring a backup:

1. BEFORE overwriting the server's files, keep a copy of `data/erasure-ledger.jsonl`. If the server is
   gone, take the file from the NEWEST backup, even when you restore an older one.
2. Restore, and start the platform.
3. Hand the newest list to the api and wait for it to finish:

```bash
docker compose exec api node packages/api/dist/cli/erasure-replay.js --ledger /app/data/erasure-ledger.newest.jsonl --execute
```

Without `--execute` the command only lists what is outstanding. It exits non-zero while any erasure is
still not applied. The api applies the ledger itself (scheduled task `erasure-replay`, every minute), so
plugin data and files are erased by the same code as the first time. A restore made from the admin keeps
the ledger by itself.

Limits: a request that matched no account and no person record (an email address alone) cannot be
recorded without storing the address.

"Delete user" by an administrator is an erasure too, and is recorded. From inside a site, an account that
other sites hold as well is only removed from that site; the erasure of such an account is done in platform
scope, where it runs on every site that holds it. If part of the data cannot be erased, the account is not removed and the reason is shown.

### Accounts erased before the list existed

```bash
docker compose exec api node packages/api/dist/cli/erasure-backfill.js --out /app/data/erasure-backfill.jsonl --datasets <plugin>:<dataset>=<strategy>
```

It reads the database and writes only that file. Apply it with `erasure-replay --ledger` as above.

## How Many Server Backup Copies Are Kept

The server's nightly backup is a program on the server, outside the platform. How many copies it keeps
is set in the console, Settings → Backups, card "Server backup copies": daily, weekly and monthly (the
shipped values are 14, 8 and 3). The platform cannot reach into that program, so the two meet in two
small files in the `data/` folder:

- `data/backup-retention.json`, written by the platform whenever one of the three settings changes and
  at every start:

```json
{ "keepDaily": 14, "keepWeekly": 8, "keepMonthly": 3, "writtenAt": "2026-12-02T09:00:00.000Z" }
```

- `data/backup-retention-read.json`, written by the backup program after each run, with the numbers it
  actually used. The screen shows it under the fields; with no such file it says that nothing has
  reported applying the numbers.

```json
{ "readAt": "2026-12-02T03:30:20Z", "keepDaily": 14, "keepWeekly": 8, "keepMonthly": 3 }
```

The program reads `backup-retention.json` before it prunes, passes the three numbers to its pruning
command, and writes the second file. Until it does, the settings change nothing on the server. The
monthly number is the longest a deleted account can still be inside a copy.

## Backup Permissions

The following permissions are seeded by migration version `7`:

- `system:backup:view`
- `system:backup:manage`
- `system:backup:restore`

The migration also maps all three permissions to the `admin` role.

## Site Transfer Bundle

The supported runtime path is the framework CLI surface:

```bash
npm run fromcode -- system site-transfer-bundle --label demo-transfer
```

The thin wrapper script delegates to the same CLI runtime:

```bash
npm run bundle:site-transfer -- --label demo-transfer
```

### Default Output

Bundles default to the repository-root artifacts directory:

```text
artifacts/site-transfer/<timestamp>-<label>/
```

The staging directory contains:

- `site-snapshot.tar.gz`
- `manifest.json`
- `import-instructions.md`
- `required-environment-keys.txt`
- `checksums.txt` unless `--skip-checksum` is used
- `<label>.tar.gz` final bundle archive
- `bundle-status.json` with `complete` or `incomplete` state

### Flags

- `--output <dir>`: Override the staging root.
- `--label <label>`: Apply a readable bundle suffix.
- `--include-public`: Include `public/` in the generated system snapshot.
- `--include-uploads`: Include `public/uploads` when `--include-public` is set. Without this flag, other `public/` assets stay included and only `public/uploads` is excluded.
- `--include-secrets`: Include `secrets/` in the generated system snapshot. This is unsafe and should only be used deliberately.
- `--skip-checksum`: Skip checksum generation for staged artifacts.

### Safety Notes

- Secrets and environment credentials stay excluded by default.
- Required environment variable names are emitted to `required-environment-keys.txt` so destination operators can rebuild secrets outside the bundle.
- Restore execution always creates a pre-restore rollback snapshot before extraction.