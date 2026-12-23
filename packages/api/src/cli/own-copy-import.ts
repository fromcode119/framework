#!/usr/bin/env node
import path from 'path';
import { BackupService, OwnCopyContents, TenantEnvironment } from '@fromcode119/core';
import { ProcessEntry } from '@fromcode119/core/process';
import { TenantImportCli } from '@api/cli/tenant-import-cli';

/**
 * `node dist/cli/own-copy-import.js`: puts the site a package came with in place on its own server.
 *
 * `tenant-import` with every answer already given: the package names its archive, its address and the
 * passphrase its credentials are sealed with. It is the live site of its address, so it arrives public.
 */
@ProcessEntry.start('own-copy-import')
export class OwnCopyImportBin {
  static async main(): Promise<number> {
    const contents = OwnCopyContents.read();
    if (!contents?.archive) throw new Error('There is no site to put in place: this server was not unpacked from a site\'s own copy.');
    process.env.TENANT_TRANSIT_PASSPHRASE = contents.passphrase;
    return TenantImportCli.main([
      '--archive', path.join(BackupService.getBackupsDirectory(), contents.archive), '--host', contents.host, '--alias', `www.${contents.host}`,
      '--environment', String(TenantEnvironment.PRODUCTION.value), '--visibility', 'public', '--execute',
    ]);
  }
}
