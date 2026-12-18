import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { AppearanceAssetService } from '@/app/services/appearance-asset-service';

/**
 * The console downloaded its appearance bundle in full on every page load: the route said `no-store`
 * and the loader added a per-load query. A rebuilt file must still be seen at once, so the browser
 * keeps asking (`no-cache`), but an unchanged file now costs a 304 instead of its whole body.
 */

let root: string;
const previous = process.env.APPEARANCE_DIR;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'appearance-assets-'));
  fs.mkdirSync(path.join(root, 'shop', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'shop', 'dist', 'bundle.js'), 'export const shop = 1;'.repeat(200));
  process.env.APPEARANCE_DIR = root;
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  process.env.APPEARANCE_DIR = previous;
});

const ask = (headers: Record<string, string> = {}) => AppearanceAssetService.serve('shop', ['bundle.js'], new Request('http://console.test/appearances/shop/ui/bundle.js', { headers }));

describe('serving an appearance file', () => {
  it('lets the browser keep it, but always asks first', () => {
    const response = ask();

    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.headers.get('etag')).toMatch(/^".+"$/);
  });

  it('answers 304 with no body while the file is unchanged', async () => {
    const etag = String(ask().headers.get('etag'));

    const again = ask({ 'if-none-match': etag });

    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
  });

  it('sends the whole file again once it is rebuilt', () => {
    const etag = String(ask().headers.get('etag'));
    fs.writeFileSync(path.join(root, 'shop', 'dist', 'bundle.js'), 'export const shop = 2;');

    expect(ask({ 'if-none-match': etag }).status).toBe(200);
  });

  it('compresses it for a browser that takes gzip', async () => {
    const response = ask({ 'accept-encoding': 'gzip, br' });

    expect(response.headers.get('content-encoding')).toBe('gzip');
    const body = Buffer.from(await response.arrayBuffer());
    expect(zlib.gunzipSync(body).toString()).toBe('export const shop = 1;'.repeat(200));
  });
});
