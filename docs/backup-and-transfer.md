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

## Nightly Copies Of The Server

Settings → Backups, card "Nightly server copies", says who makes them. There are three answers, and the
card states plainly what each one means:

- **The platform** (the shipped value). Every night after the set time (03:30 by the server's clock as
  shipped) the api copies the database and the folders a site writes — `data/`, `plugins/`, `themes/`,
  `appearance/`, the uploads and the private files — into `backups/nightly/<YYYY-MM-DD>/`. A file that
  did not change since the copy before is a hard link to it, so each night adds only the database dump
  and what changed. The task runs every five minutes and makes the day's copy once it is due, so a server
  that was down at that hour makes it when it is back. A copy that would leave less than 5% of the disk
  free (at most 2 GB) is refused and the card says why. The copies are on the same disk as the site:
  download one from the list to keep it elsewhere.
- **A program on the server** (Borg, say). The platform makes no copies of its own. See below for how
  the keep numbers reach that program; until it reports a copy, the card says to assume there are none.
- **Nobody.** No automatic copies are made, and the card says so.

How many are kept: daily, weekly and monthly (14, 8 and 3 as shipped), by Borg's `prune` rule — the newest
copy of each of the newest N days, then of each of N earlier weeks, then of N earlier months. The platform
applies them itself after each copy; a program on the server reads them as described below.

A nightly copy is restored from the list (Restore, with the typed confirmation): the database is replaced
in one transaction — a dump that does not apply changes nothing — and then the folders are made equal to
the copy. A safety snapshot is taken first, the erasure ledger is kept, and the platform restarts when it
is done. Download sends the copy as a `.tar.gz`.

The database is read through its own login, `<owner>_backup`: SELECT on what the owner owns and nothing
else (granted by the owner at every start), and past row-level security, because the tables that force it hide rows even from the schema owner, and a dump
missing rows is not a backup. `fromcode db bootstrap-roles` creates it at start, from the privileged
connection the app never holds; its password is derived from the owner's, so nothing new is stored. On a
database whose roles the operator manages, create that login yourself, or the copy fails and says why.

### When a program on the server makes the copies

The program cannot ask the database, so the platform and it meet in two small files in `data/`:

- `data/backup-retention.json`, written by the platform whenever one of the three settings changes and
  at every start:

```json
{ "keepDaily": 14, "keepWeekly": 8, "keepMonthly": 3, "writtenAt": "2026-12-02T09:00:00.000Z" }
```

- `data/backup-retention-read.json`, written by the backup program after each run, with the numbers it
  actually used. The card shows it; with no such file it says that nothing has reported making a copy.

```json
{ "readAt": "2026-12-02T03:30:20Z", "keepDaily": 14, "keepWeekly": 8, "keepMonthly": 3 }
```

The program reads `backup-retention.json` before it prunes, passes the three numbers to its pruning
command, and writes the second file. The monthly number is the longest a deleted account can still be
inside a copy.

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