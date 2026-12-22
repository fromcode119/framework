import { describe, expect, it } from 'vitest';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { PluginOpenRoutes } from '@core/plugin/context/plugin-open-routes';

const base = ApiPathUtils.pluginPath('').replace(/\/+$/, '');
const open = { access: AccessLevel.PUBLIC, whilePrivate: true };

describe('PluginOpenRoutes', () => {
  it('opens exactly a declared public GET, segment by segment, in any letter case', () => {
    PluginOpenRoutes.register('shortener', '/shortener/go/:code', open, 'get');
    expect(PluginOpenRoutes.isOpen('GET', `${base}/shortener/go/Ab12_x`)).toBe(true);
    expect(PluginOpenRoutes.isOpen('get', `${base}/SHORTENER/go/Ab12?utm=1`)).toBe(true);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/shortener/go/Ab12/`)).toBe(true);
    expect(PluginOpenRoutes.isOpen('HEAD', `${base}/shortener/go/Ab12_x`)).toBe(true);
  });

  it('opens nothing beside it: another method, a longer or shorter path, another plugin, another base', () => {
    PluginOpenRoutes.register('shortener', '/shortener/go/:code', open, 'get');
    expect(PluginOpenRoutes.isOpen('POST', `${base}/shortener/go/Ab12`)).toBe(false);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/shortener/go/Ab12/more`)).toBe(false);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/shortener/go`)).toBe(false);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/other/go/Ab12`)).toBe(false);
    expect(PluginOpenRoutes.isOpen('GET', '/api/content/shortener/go/Ab12')).toBe(false);
  });

  it('records nothing for a route that did not declare it', () => {
    PluginOpenRoutes.register('quiet', '/quiet/go/:code', { access: AccessLevel.PUBLIC }, 'get');
    PluginOpenRoutes.register('quiet', '/quiet/list', undefined, 'get');
    expect(PluginOpenRoutes.isOpen('GET', `${base}/quiet/go/x`)).toBe(false);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/quiet/list`)).toBe(false);
  });

  it('takes the answer to a link that was sent: a declared public POST naming one thing, and never the GET in its place', () => {
    PluginOpenRoutes.register('offers', '/offers/o/:token/:answer', open, 'post');
    expect(PluginOpenRoutes.isOpen('POST', `${base}/offers/o/Ab12/yes`)).toBe(true);
    expect(PluginOpenRoutes.isOpen('GET', `${base}/offers/o/Ab12/yes`)).toBe(false);
  });

  it('refuses the declaration on anything else', () => {
    expect(() => PluginOpenRoutes.register('x', '/x/go', { ...open, access: AccessLevel.AUTHENTICATED }, 'get')).toThrow(/only a public GET/);
    expect(() => PluginOpenRoutes.register('x', '/x/go', open, 'post')).toThrow(/only a public GET/);
  });
});
