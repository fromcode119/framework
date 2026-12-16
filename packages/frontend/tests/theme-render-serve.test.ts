import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ThemeRenderServe } from '@/lib/ssr/host/theme-render-serve';

/** The Node render host answers the native front the way a native program guest does. */
describe('ThemeRenderServe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'render-serve-'));
  const socket = join(dir, 'render.sock');
  const cwd = process.cwd();

  const call = (method: string, path: string, body?: unknown): Promise<{ status: number; text: string }> => new Promise((resolve, reject) => {
    const sent = body === undefined ? '' : JSON.stringify(body);
    const ask = request({ socketPath: socket, method, path, headers: { 'content-length': Buffer.byteLength(sent) } }, (answer) => {
      const chunks: Buffer[] = [];
      answer.on('data', (chunk: Buffer) => chunks.push(chunk));
      answer.on('end', () => resolve({ status: answer.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
    });
    ask.on('error', reject);
    ask.end(sent);
  });

  beforeAll(async () => {
    await new ThemeRenderServe({ themesDir: join(dir, 'themes'), pluginsDir: join(dir, 'plugins'), frontendDir: cwd }).listen(socket, 0o666);
  });

  afterAll(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it('opens its socket to the front and says when it is ready', async () => {
    expect(statSync(socket).mode & 0o777).toBe(0o666);
    expect((await call('GET', '/health')).status).toBe(200);
  });

  it('answers 409 for a part it does not keep, and uses one it was given', async () => {
    const page = { args: [{ config: {} }], now: 0, shared: [{ arg: 0, key: 'serverTranslations', name: 'serverTranslations-1' }] };
    expect((await call('POST', '/logic/page', page)).status).toBe(409);
    expect((await call('PUT', '/shared/serverTranslations-1', { a: 'b' })).status).toBe(204);
    // A config naming no theme builds no world: the page has no markup, as a Node render host answers it.
    const answered = await call('POST', '/logic/page', page);
    expect(answered).toEqual({ status: 200, text: 'null' });
  });

  it('says what went wrong rather than answering a route it does not have', async () => {
    expect((await call('POST', '/logic/nothing', { args: [{}] })).status).toBe(500);
    expect((await call('GET', '/elsewhere')).status).toBe(404);
  });
});
