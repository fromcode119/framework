import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import { AddressInfo } from 'net';
import { ApiContextProxy } from '@core/plugin/context/api';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { PluginHostRegistrations } from '@core/plugin/host/plugin-host-registrations';
import { PluginGuestRegistrationKind } from '@core/plugin/host/enums/plugin-guest-registration-kind.enum';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

/**
 * Production: an update of a plugin added two platform routes. The plugin's first boot had mounted its
 * catch-all router (`use('/')`) and Express keeps mount order, so the new routes sat behind it and the
 * catch-all answered them "NOT_A_PLATFORM_ROUTE" until the api restarted.
 */
describe('a platform route a plugin update adds after its catch-all', () => {
  const servers: Array<{ close: () => void }> = [];
  const base = ApiPathUtils.pluginPath('').replace(/\/+$/, '');
  let url = '';
  let registrations: PluginHostRegistrations;
  let context: any;

  beforeAll(async () => {
    const plugin: any = { manifest: { slug: 'meta', version: '1.0.0', platform: true }, state: PluginState.ACTIVE };
    const router = express.Router();
    const manager: any = { apiHost: router, plugins: new Map([['meta', plugin]]) };
    const security: any = { hasCapability: () => true, handleViolation: () => undefined, handleRateLimit: () => undefined };
    context = { api: ApiContextProxy.createApiProxy(plugin, manager, { debug: () => undefined } as any, security) };
    registrations = new PluginHostRegistrations('meta', {} as any, async () => undefined, async () => undefined, {} as any, async () => undefined, () => true);
    (registrations as any).forwardRequest = (req: express.Request, res: express.Response) => { res.json({ answered: req.path }); };
    const app = express();
    app.use(base, router);
    url = await new Promise<string>((resolve) => { const s = app.listen(0, () => resolve(`http://127.0.0.1:${(s.address() as AddressInfo).port}${base}`)); servers.push(s); });
  });
  afterAll(() => servers.forEach((s) => s.close()));

  const apply = (registration: Record<string, unknown>) => registrations.apply(context, registration as any);

  it('is answered by that route, not refused by the catch-all', async () => {
    apply({ kind: String(PluginGuestRegistrationKind.USE.value), path: '/meta/' });
    apply({ kind: String(PluginGuestRegistrationKind.ROUTE.value), method: 'post', path: '/meta/platform/webhooks/new', access: { level: 'public' }, platform: true });

    const res = await fetch(`${url}/meta/platform/webhooks/new`, { method: 'POST' });
    expect(res.status).toBe(200);
  });

  it('still lets no catch-all answer a platform path nobody declared', async () => {
    const res = await fetch(`${url}/meta/platform/webhooks/missing`, { method: 'POST' });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('answered');
  });
});
