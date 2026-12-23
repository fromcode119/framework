// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { ConsoleMountConstants } from '@fromcode119/core/client';
import { AdminProxy } from '@/lib/admin-proxy';

describe("AdminProxy — the platform's pages", () => {
  const ask = (path: string, headers: Record<string, string> = {}) =>
    AdminProxy.handle(new NextRequest(`https://console.example.test${path}`, { headers: { cookie: 'fc_token=t', ...headers } }));
  const mountOf = (response: Response) => response.headers.get(`x-middleware-request-${ConsoleMountConstants.HEADER}`);

  it('serves the same route, telling the page it stands under the platform', () => {
    const response = ask('/platform/settings/updates');
    expect(new URL(response.headers.get('x-middleware-rewrite') || '').pathname).toBe('/settings/updates');
    expect(mountOf(response)).toBe('/platform');
  });

  it('keeps the mount the console itself is served under', () => {
    expect(mountOf(ask('/platform/plugins', { [ConsoleMountConstants.HEADER]: '/desk' }))).toBe('/desk/platform');
  });

  it('leaves every other page alone, one that only begins with the same letters included', () => {
    expect(ask('/settings/updates').headers.get('x-middleware-rewrite')).toBeNull();
    expect(ask('/platforms').headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('sends signing in and setting up to their own addresses', () => {
    expect(new URL(ask('/platform/login').headers.get('location') || '').pathname).toBe('/login');
    expect(new URL(ask('/platform/setup').headers.get('location') || '').pathname).toBe('/setup');
  });
});
