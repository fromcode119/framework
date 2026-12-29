import { chmodSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestProcessLaunchers } from '@fromcode119/core/process';
import { ThemeLocation } from '../src/plan/ssr/theme-location';

/** A site's page is drawn by the platform's theme or the site's own, never by another site's. */
describe('ThemeLocation', () => {
  let themes: string;
  beforeEach(() => {
    themes = mkdtempSync(join(tmpdir(), 'fc-themes-'));
    for (const dir of ['shared', 'tenants/site-1/mine', 'tenants/site-1/shared']) mkdirSync(join(themes, dir), { recursive: true });
    chmodSync(join(themes, 'tenants'), 0o700);
    vi.spyOn(GuestProcessLaunchers, 'current').mockReturnValue({ isolatesIdentity: true } as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(themes, { recursive: true, force: true });
  });

  it("does not run a site's own theme where its process could reach what is not its own", () => {
    const theme = ThemeLocation.of(themes, 'mine', 'site-1');
    chmodSync(join(themes, 'tenants'), 0o755);
    expect(() => theme.guestFiles(['ui-ssr'])).toThrow(/readable by other processes/);
    chmodSync(join(themes, 'tenants'), 0o700);
    vi.spyOn(GuestProcessLaunchers, 'current').mockReturnValue({ isolatesIdentity: false } as never);
    expect(() => theme.guestFiles(['ui-ssr'])).toThrow(/a user of its own/);
    expect(ThemeLocation.of(themes, 'shared', 'site-1').guestFiles(['ui-ssr'])).toEqual([]);
  });

  it("finds the site's own theme, and gives its process a copy", () => {
    const theme = ThemeLocation.of(themes, 'mine', 'site-1');
    expect(theme.dir).toBe(join(themes, 'tenants', 'site-1', 'mine'));
    expect(theme.name).toBe('site-1/mine');
    expect(theme.guestFiles(['ui-ssr'])).toEqual([{ name: 'mine', from: theme.dir, only: ['ui-ssr'] }]);
    expect(theme.themesDirFor('/copy', themes)).toBe('/copy');
  });

  it("prefers the platform's theme, read where it is", () => {
    const theme = ThemeLocation.of(themes, 'shared', 'site-1');
    expect(theme.dir).toBe(join(themes, 'shared'));
    expect(theme.guestFiles(['ui-ssr'])).toEqual([]);
    expect(theme.themesDirFor('/copy', themes)).toBe(themes);
  });

  it.each(['site-2', '', '..', '../tenants/site-1'])('does not reach another site\'s theme from "%s"', (site) => {
    expect(ThemeLocation.of(themes, 'mine', site).owner).toBe('');
  });
});
