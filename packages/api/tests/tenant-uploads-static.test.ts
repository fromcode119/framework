import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import express from 'express';
import request from 'supertest';
import { TenantUploadsStatic } from '@api/server/tenant-uploads-static';

/**
 * Serving `/uploads` for the site the request is for, WITHOUT 404ing what came before.
 *
 * The isolation half is easy and the compatibility half is the one that matters. Files written before
 * sites had their own directory sit flat in the shared parent, and there is no record of who uploaded
 * them — most have no media row at all. Resolving reads to the per-site directory alone would 404 the
 * overwhelming majority of existing images, which is a failure this platform has already had once.
 *
 * So: the site's own directory first, the shared parent behind it. New files are isolated by where
 * they are written; old ones keep resolving. The fallback cannot become a hole for new uploads,
 * because new uploads are not in the shared parent to be found.
 */

const HOSTS: Record<string, string> = { 'a.test': 'site-a', 'b.test': 'site-b', 'app.a.test': 'site-a' };

vi.mock('@fromcode119/core', async () => {
  const actual = await vi.importActual<any>('@fromcode119/core');
  return {
    ...actual,
    TenantMode: { isEnabled: () => true },
    TenantResolverService: {
      shared: () => ({ resolveByHost: async (host: string) => (HOSTS[host] ? { id: HOSTS[host], roleFor: (at: string) => (at.startsWith('app.') ? actual.TenantHostRole.CUSTOMER_CONSOLE : actual.TenantHostRole.STOREFRONT) } : null) }),
    },
    ProjectPaths: {
      getUploadsRoot: () => (globalThis as any).__uploadsRoot,
      siteUploadsDir: (root: string, id: string) => actual.ProjectPaths.siteUploadsDir(root, id),
      isTenantArtifactsDir: (name: string) => actual.ProjectPaths.isTenantArtifactsDir(name),
    },
    SystemConstants: { STORAGE: { TENANTS_SUBDIR: 'tenants' } },
    Logger: class { info() {} warn() {} error() {} },
  };
});

describe('tenant-scoped uploads static', () => {
  let root: string;
  let app: express.Express;

  const write = (dir: string, name: string, body: string) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-static-'));
    (globalThis as any).__uploadsRoot = root;

    write(path.join(root, 'tenants', 'site-a'), 'own.txt', 'A');
    write(path.join(root, 'tenants', 'site-b'), 'own.txt', 'B');
    write(root, 'legacy.txt', 'OLD');

    app = express();
    app.use('/uploads', new TenantUploadsStatic({}, {}).middleware());
  });

  // No `vi.resetModules()`: the module is imported once at the top, and resetting the registry between
  // cases raced that import — the suite failed once in a full run and passed alone, which is the worst
  // way for a test to be wrong.
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('serves a site its OWN file', async () => {
    const res = await request(app).get('/uploads/own.txt').set('Host', 'a.test');
    expect(res.status).toBe(200);
    expect(res.text).toBe('A');
  });

  it('serves each site a DIFFERENT file under the same name', async () => {
    // The same URL, two answers. Before this, one flat directory meant one answer for everyone.
    const a = await request(app).get('/uploads/own.txt').set('Host', 'a.test');
    const b = await request(app).get('/uploads/own.txt').set('Host', 'b.test');

    expect(a.text).toBe('A');
    expect(b.text).toBe('B');
  });

  it('does NOT serve one site a file that exists only in another’s directory', async () => {
    write(path.join(root, 'tenants', 'site-a'), 'secret.txt', 'A-ONLY');

    const res = await request(app).get('/uploads/secret.txt').set('Host', 'b.test');

    expect(res.status).toBe(404);
  });

  it.each([
    '/uploads/tenants/site-a/own.txt',
    '/uploads/%74enants/site-a/own.txt',
    '/uploads/x/../tenants/site-a/own.txt',
  ])('does NOT serve another site’s file by naming its directory: %s', async (url) => {
    const res = await request(app).get(url).set('Host', 'b.test');
    expect(res.status).toBe(404);
  });

  it('does NOT serve a site file by its directory to a host that names no site', async () => {
    const res = await request(app).get('/uploads/tenants/site-a/own.txt').set('Host', 'unknown.test');
    expect(res.status).toBe(404);
  });

  it('STILL serves a legacy file from the shared parent — the thing that must not break', async () => {
    const res = await request(app).get('/uploads/legacy.txt').set('Host', 'a.test');

    expect(res.status).toBe(200);
    expect(res.text).toBe('OLD');
  });

  it('serves legacy files to a host that names no site, as it always did', async () => {
    const res = await request(app).get('/uploads/legacy.txt').set('Host', 'unknown.test');

    expect(res.status).toBe(200);
    expect(res.text).toBe('OLD');
  });

  it('prefers the site’s own file over a legacy one of the same name', async () => {
    write(root, 'own.txt', 'SHARED');

    const res = await request(app).get('/uploads/own.txt').set('Host', 'a.test');

    expect(res.text).toBe('A');
  });

  it('404s a file that exists nowhere', async () => {
    const res = await request(app).get('/uploads/nothing.txt').set('Host', 'a.test');
    expect(res.status).toBe(404);
  });

  it('serves the shared console the file of the site its session is in', async () => {
    // The console's host names no site; the admin's session does.
    const console = express();
    console.use('/uploads', new TenantUploadsStatic({}, {}, async (req) => (String(req.headers.cookie).includes('site-a') ? 'site-a' : null)).middleware());

    const inSite = await request(console).get('/uploads/own.txt').set('Host', 'console.test').set('Cookie', 'fc_token=site-a');
    const noSession = await request(console).get('/uploads/own.txt').set('Host', 'console.test');

    expect(inSite.text).toBe('A');
    expect(noSession.status).toBe(404);
  });

  it('serves a customers’ console the file of the site the person bought, not of the site that sells', async () => {
    const consoleApp = express();
    consoleApp.use('/uploads', new TenantUploadsStatic({}, {}, async (req) => (req.headers.cookie ? 'site-b' : null)).middleware());

    expect((await request(consoleApp).get('/uploads/own.txt').set('Host', 'app.a.test').set('Cookie', 'fc_token=x')).text).toBe('B');
    expect((await request(consoleApp).get('/uploads/own.txt').set('Host', 'app.a.test')).text).toBe('A');
  });

  it('never lets a session override the site a host names', async () => {
    const shop = express();
    shop.use('/uploads', new TenantUploadsStatic({}, {}, async () => 'site-a').middleware());

    const res = await request(shop).get('/uploads/own.txt').set('Host', 'b.test');

    expect(res.text).toBe('B');
  });
});
