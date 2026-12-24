import fs from 'fs';
import os from 'os';
import path from 'path';
import { generateKeyPairSync, sign, KeyObject } from 'crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExtensionLicenceCheck } from '@core/plugin/licence/extension-licence-check';
import { ExtensionLicenceSeal } from '@core/plugin/licence/extension-licence-seal';

describe('ExtensionLicenceCheck', () => {
  let root: string;
  let extension: string;
  let keys: string;
  let privateKey: KeyObject;
  let publicKey: string;

  const token = (payload: Record<string, unknown>, key = privateKey): string => {
    const bytes = Buffer.from(JSON.stringify(payload));
    return `KEY.${bytes.toString('base64url')}.${sign(null, bytes, key).toString('base64url')}`;
  };
  const terms = (extra: Record<string, unknown> = {}) => ({ product: 'sample', lid: 'A-1', hosts: ['roofer.co.uk'], extensions: { diary: '1.4.0' }, ...extra });
  const issue = (value: string) => fs.writeFileSync(path.join(keys, 'site.lic'), `${value}\n`);
  const check = (version = '1.4.0', hosts = ['https://www.roofer.co.uk']) => new ExtensionLicenceCheck(async () => hosts, () => keys).of('diary', version, extension);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'licence-'));
    extension = path.join(root, 'diary');
    keys = path.join(root, 'licences');
    fs.mkdirSync(extension);
    fs.mkdirSync(keys);
    const pair = generateKeyPairSync('ed25519');
    privateKey = pair.privateKey;
    publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    ExtensionLicenceSeal.write(extension, { product: 'sample', publicKey });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('never asks an extension that carries no seal', async () => {
    fs.rmSync(path.join(extension, ExtensionLicenceSeal.FILE));
    expect((await check()).ok).toBe(true);
  });

  it('says where the key goes when there is none', async () => {
    const verdict = await check();
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain('data/licences');
  });

  it('runs with a key for this address, its console, and this version or an older one', async () => {
    issue(token(terms()));
    expect((await check()).ok).toBe(true);
    expect((await check('1.3.9', ['admin.roofer.co.uk'])).ok).toBe(true);
  });

  it('refuses a newer version than the key covers', async () => {
    issue(token(terms()));
    expect((await check('1.5.0')).message).toContain('covers version 1.4.0');
  });

  it('refuses another address, and one that only ends in the same letters', async () => {
    issue(token(terms()));
    expect((await check('1.4.0', ['plumber.co.uk'])).ok).toBe(false);
    expect((await check('1.4.0', ['otherroofer.co.uk'])).ok).toBe(false);
    expect((await check('1.4.0', ['shop.roofer.co.uk'])).ok).toBe(false);
    issue(token(terms({ hosts: ['co.uk'] })));
    expect((await check('1.4.0', ['roofer.co.uk'])).ok).toBe(false);
  });

  it('does not ask for an address where there is none to compare', async () => {
    issue(token(terms()));
    expect((await check('1.4.0', [])).ok).toBe(true);
    expect((await check('1.4.0', ['http://203.0.113.9', 'http://localhost:3000'])).ok).toBe(true);
  });

  it('refuses a key somebody else signed, a changed one, and one for another product', async () => {
    issue(token(terms(), generateKeyPairSync('ed25519').privateKey));
    expect((await check()).ok).toBe(false);
    const [prefix, , signature] = token(terms()).split('.');
    issue(`${prefix}.${Buffer.from(JSON.stringify(terms({ hosts: ['plumber.co.uk'] }))).toString('base64url')}.${signature}`);
    expect((await check('1.4.0', ['plumber.co.uk'])).ok).toBe(false);
    issue(token(terms({ product: 'other' })));
    expect((await check()).ok).toBe(false);
  });

  it('refuses a seal it cannot read', async () => {
    fs.writeFileSync(path.join(extension, ExtensionLicenceSeal.FILE), '{}');
    expect((await check()).ok).toBe(false);
  });
});
