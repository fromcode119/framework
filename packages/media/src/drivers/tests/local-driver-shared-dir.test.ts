import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageDriver } from '@media/drivers/local-driver';

/** Files written before a directory was split sit in the shared parent; a shop's product images 404'd without them. */
describe('LocalStorageDriver with a shared directory', () => {
  let root = '';
  let driver: LocalStorageDriver;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'fc-local-shared-'));
    await fs.mkdir(path.join(root, 'tenants', 'one'), { recursive: true });
    await fs.mkdir(path.join(root, 'tenants', 'two'), { recursive: true });
    await fs.writeFile(path.join(root, 'old.jpg'), 'old');
    await fs.writeFile(path.join(root, 'tenants', 'two', 'private.jpg'), 'two');
    driver = new LocalStorageDriver(() => path.join(root, 'tenants', 'one'), '/uploads', root);
  });

  afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

  it('reads and streams an older file, and prefers its own', async () => {
    expect((await driver.read('/uploads/old.jpg')).toString()).toBe('old');
    const chunks: Buffer[] = [];
    for await (const chunk of await driver.stream('old.jpg')) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe('old');

    await fs.writeFile(path.join(root, 'tenants', 'one', 'old.jpg'), 'own');
    expect((await driver.read('old.jpg')).toString()).toBe('own');
  });

  it('deletes an older file, so a deleted or now private one is no longer served', async () => {
    await expect(driver.delete('/uploads/old.jpg')).rejects.toThrow();
    await driver.deleteShared('/uploads/old.jpg');
    await expect(fs.access(path.join(root, 'old.jpg'))).rejects.toThrow();
  });

  it("never reaches another directory's file", async () => {
    await expect(driver.read('tenants/two/private.jpg')).rejects.toThrow();
    await expect(driver.read('../two/private.jpg')).rejects.toThrow(/escapes/);
    await driver.deleteShared('tenants/two/private.jpg');
    expect(await fs.readFile(path.join(root, 'tenants', 'two', 'private.jpg'), 'utf8')).toBe('two');
  });
});
