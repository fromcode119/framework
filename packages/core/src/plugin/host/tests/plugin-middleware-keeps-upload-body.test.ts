import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { PluginGuestHttp } from '@core/plugin/host/plugin-guest-http';
import { PluginHostHttpProxy } from '@core/plugin/host/plugin-host-http-proxy';

/**
 * A body can be read once. A plugin's middleware that steps aside used to have read it: every file larger
 * than the socket's first chunks (about 42 KB) reached the media library as "No file uploaded".
 */
describe('a request a plugin middleware lets through', () => {
  const closers: Array<() => Promise<void>> = [];
  const socket = path.join(os.tmpdir(), `fc-middleware-body-${process.pid}.sock`);
  afterEach(async () => {
    for (const close of closers.splice(0)) await close();
    fs.rmSync(socket, { force: true });
  });

  const received = async (targetPath: string | undefined, body: Buffer): Promise<{ plugin: number; route: number }> => {
    let plugin = 0;
    const upstream = http.createServer((req, res) => {
      req.on('data', (chunk: Buffer) => { plugin += chunk.length; });
      req.on('end', () => { res.setHeader(PluginGuestHttp.HEADER_NEXT, '1'); res.end(); });
    });
    await new Promise<void>((resolve) => upstream.listen(socket, resolve));
    closers.push(() => new Promise<void>((resolve) => upstream.close(() => resolve())));

    const proxy = new PluginHostHttpProxy(socket);
    const host = express();
    host.use((req, res, next) => {
      void proxy.forward(req, res, next, { token: 't', tenantId: 'site', locale: 'en', siteLocale: 'en', revision: '', cacheMaxAgeMs: 0, targetPath }, 5000, () => undefined);
    });
    host.post('/upload', express.raw({ type: () => true, limit: '5mb' }), (req, res) => res.json({ route: Buffer.isBuffer(req.body) ? req.body.length : 0 }));

    const reply = await request(host).post('/upload').set('Content-Type', 'multipart/form-data; boundary=x').send(body);
    return { plugin, route: reply.body.route };
  };

  it('reaches its route with the whole body', async () => {
    const body = Buffer.alloc(1_000_000, 65);
    expect(await received(`${PluginGuestHttp.MIDDLEWARE_PATH}/gate`, body)).toEqual({ plugin: 0, route: body.length });
  });

  it("a plugin's own route still receives the whole body", async () => {
    const body = Buffer.alloc(1_000_000, 65);
    expect((await received('/plugin/upload', body)).plugin).toBe(body.length);
  });
});
