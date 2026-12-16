import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { PluginGuestHttp } from '@core/plugin/host/plugin-guest-http';
import { PluginGuestRehearsal } from '@core/plugin/host/memory/plugin-guest-rehearsal';

describe('PluginGuestRehearsal', () => {
  it('is not use; a real request is', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-rh-'));
    const socketPath = path.join(dir, 'r.sock');
    const noteUse = vi.fn();
    const server = new PluginGuestHttp(socketPath, {} as never, 0o600, undefined, PluginGuestRehearsal.middleware(noteUse));
    await server.listen();
    await PluginGuestRehearsal.run(socketPath);
    expect(noteUse).not.toHaveBeenCalled();
    const status = await new Promise((resolve) => { http.get({ socketPath, path: '/nothing' }, (res) => { res.resume(); resolve(res.statusCode); }); });
    expect(status).toBe(404);
    expect(noteUse).toHaveBeenCalledTimes(1);
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('never fails when nobody answers', async () => {
    await expect(PluginGuestRehearsal.run('/nowhere/r.sock')).resolves.toBeUndefined();
  });
});
