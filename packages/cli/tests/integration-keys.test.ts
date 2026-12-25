import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrationKeysDocument } from '@cli/services/integration-keys/integration-keys-document';
import { IntegrationKeysSync } from '@cli/services/integration-keys/integration-keys-sync';

/** What a keys file sends, and that a mistake in it sends nothing. */
describe('integration keys', () => {
  let root = '';
  let folder = '';
  let sent: { url: string; init: any }[] = [];
  const integration = {
    label: 'Mail',
    allowMultipleActiveProviders: false,
    providers: [{ key: 'one', label: 'One', fields: [{ name: 'host', required: true }, { name: 'pass' }] }, { key: 'two', label: 'Two', fields: [{ name: 'host' }] }],
    storedProviders: [{ id: 'one-1', name: 'One', providerKey: 'one', enabled: false, config: { host: 'kept', pass: 'MASK' } }, { id: 'two-1', name: 'Two', providerKey: 'two', enabled: true, config: {} }],
  };

  const sync = (integrations: unknown[]): IntegrationKeysSync => {
    fs.writeJsonSync(path.join(folder, 'integrations.json'), { api: 'https://console.example.test', site: 'shop', apiKeyFile: 'access.key', integrations });
    return new IntegrationKeysSync(IntegrationKeysDocument.find(folder)[0]);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'integration-keys-'));
    folder = path.join(root, 'keys', 'shop');
    fs.mkdirpSync(folder);
    fs.writeFileSync(path.join(folder, 'access.key'), 'token\n', { mode: 0o600 });
    fs.writeFileSync(path.join(folder, 'mail.env'), 'PASS="new secret"\n');
    sent = [];
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      sent.push({ url, init });
      return new Response(JSON.stringify(integration), { status: 200 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fs.removeSync(root);
  });

  it('updates the saved entry, keeps its other values and leaves it switched off', async () => {
    const keys = sync([{ type: 'mail', provider: 'one', values: { pass: { file: 'mail.env', env: 'PASS' } } }]);
    const [change] = await keys.plan();
    await keys.apply(change);
    const { init } = sent[1];
    expect(init.headers).toMatchObject({ 'x-api-key': 'token', 'x-fc-site': 'shop' });
    expect(JSON.parse(init.body)).toMatchObject({ providerId: 'one-1', makeActive: false, enabled: false, config: { host: 'kept', pass: 'new secret' } });
    expect(JSON.stringify({ ...change, body: null })).not.toContain('new secret');
  });

  it('says what a new entry turns off when the integration runs one provider at a time', async () => {
    const [change] = await sync([{ type: 'mail', provider: 'one', name: 'Second', values: { host: 'h' } }]).plan();
    expect(change).toMatchObject({ isNew: true, turnsOff: ['Two'] });
  });

  it('sends nothing when any entry is wrong', async () => {
    const keys = sync([{ type: 'mail', provider: 'one', values: { host: 'h' } }, { type: 'mail', provider: 'one', values: { hots: 'h' } }]);
    await expect(keys.plan()).rejects.toThrow('no field "hots"');
    expect(sent.every(({ init }) => init.method === 'GET')).toBe(true);
  });

  it.each(['http://console.example.com', 'http://shop.local', 'http://shop.test'])('refuses %s, which is not https', (api) => {
    fs.writeJsonSync(path.join(folder, 'integrations.json'), { api, integrations: [{ type: 'mail', provider: 'one', values: { host: 'h' } }] });
    expect(() => IntegrationKeysDocument.find(folder)).toThrow('not https');
  });

  it('keeps the token of the environment for the platform the environment names', () => {
    vi.stubEnv('FROMCODE_API_KEY', 'token');
    vi.stubEnv('FROMCODE_API_URL', 'https://console.example.test');
    const file = path.join(folder, 'integrations.json');
    const at = (api: string): IntegrationKeysSync => {
      fs.writeJsonSync(file, { api, integrations: [{ type: 'mail', provider: 'one', values: { host: 'h' } }] });
      return new IntegrationKeysSync(IntegrationKeysDocument.read(file, folder));
    };
    expect(() => at('https://console.example.test/')).not.toThrow();
    expect(() => at('https://elsewhere.example.test')).toThrow('apiKeyFile');
    vi.unstubAllEnvs();
  });

  it('reads only inside the folder named on the command line, also through a link', async () => {
    const keys = path.join(root, 'keys');
    fs.outputFileSync(path.join(keys, 'shared', 'one.key'), 'shared');
    fs.outputFileSync(path.join(root, '.ssh', 'id'), 'private');
    fs.symlinkSync(path.join(root, '.ssh', 'id'), path.join(folder, 'link.key'));
    const at = (file: string, target: string, only?: string): Promise<unknown> => {
      sync([{ type: 'mail', provider: 'one', values: { pass: { file } } }]);
      return new IntegrationKeysSync(IntegrationKeysDocument.find(target, only)[0]).plan();
    };
    await expect(at('../shared/one.key', keys, 'shop')).resolves.toHaveLength(1);
    await expect(at('../shared/one.key', folder)).rejects.toThrow('outside');
    await expect(at('../../.ssh/id', keys, 'shop')).rejects.toThrow('outside');
    await expect(at('link.key', keys, 'shop')).rejects.toThrow('outside');
  });

  it('refuses a private file beside a keys file placed in a home folder', async () => {
    fs.outputFileSync(path.join(root, '.ssh', 'id'), 'private');
    fs.writeFileSync(path.join(root, 'keys', 'access.key'), 'token', { mode: 0o600 });
    fs.writeJsonSync(path.join(root, 'keys', 'integrations.json'), { api: 'https://console.example.test', apiKeyFile: 'access.key', integrations: [{ type: 'mail', provider: 'one', values: { pass: { file: '../.ssh/id' } } }] });
    await expect(new IntegrationKeysSync(IntegrationKeysDocument.find(path.join(root, 'keys'))[0]).plan()).rejects.toThrow('outside');
  });

  it('refuses hidden files, and a home folder as the place keys are kept', async () => {
    fs.outputFileSync(path.join(folder, '.ssh', 'id'), 'private');
    fs.writeFileSync(path.join(folder, 'one.key'), 'one');
    const at = (file: string): Promise<unknown> => sync([{ type: 'mail', provider: 'one', values: { pass: { file } } }]).plan();
    await expect(at('.ssh/id')).rejects.toThrow('hidden');
    await expect(at('one.key')).resolves.toHaveLength(1);
    const home = vi.spyOn(os, 'homedir');
    try {
      for (const place of [folder, path.join(folder, '.ssh')]) {
        home.mockReturnValue(place);
        expect(() => at('one.key')).toThrow('folder of their own');
      }
      // A disk that ignores case answers to the same folder spelled differently.
      if (fs.existsSync(folder.toUpperCase())) {
        home.mockReturnValue(folder.toUpperCase());
        expect(() => at('one.key')).toThrow('folder of their own');
      }
    } finally {
      home.mockRestore();
    }
  });

  it('does not follow a redirect with the token', async () => {
    const keys = sync([{ type: 'mail', provider: 'one', values: { host: 'h' } }]);
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      sent.push({ url, init });
      return new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.test' } });
    });
    await expect(keys.plan()).rejects.toThrow('redirect');
    expect(sent).toHaveLength(1);
    expect(sent[0].init.redirect).toBe('manual');
  });
});
