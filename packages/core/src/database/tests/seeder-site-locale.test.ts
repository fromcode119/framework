import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { Seeder } from '@core/database/seeder';
import { SiteLocaleAccess } from '@core/i18n/site-locale-access';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seeder-locale-'));
const file = path.join(dir, 'seed.cjs');
fs.writeFileSync(file, 'module.exports.seed = (db, sql, site) => { db.seen = site.locale; };');

describe('Seeder - the language of the site', () => {
  afterEach(() => SiteLocaleAccess.configure(async () => ''));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('hands the seed the language the site is kept in', async () => {
    SiteLocaleAccess.configure(async () => 'bg');
    const db: any = {};
    await RequestContextUtils.storage.run({ tenantId: 'shop' } as any, () => new Seeder(db, () => 'en').seed(file));
    expect(db.seen).toBe('bg');
  });

  it('falls back to the platform language for a site that states none', async () => {
    SiteLocaleAccess.configure(async () => '');
    const db: any = {};
    await RequestContextUtils.storage.run({ tenantId: 'shop' } as any, () => new Seeder(db, () => 'en').seed(file));
    expect(db.seen).toBe('en');
  });
});
