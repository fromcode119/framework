import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemConstants } from '@fromcode119/core';
import { SiteHoldingPage } from '@api/services/tenants/site-holding-page';

const variables = { stepOne: 'Details received', stepTwo: 'Writing pages', stepTwoNote: 'One per service', stepThree: '' };
const theme = { slug: 'acme', version: '1.0.0', variables, holdingPage: { stages: [{ label: 'stepOne' }, { label: 'stepTwo', note: 'stepTwoNote' }, { label: 'stepThree' }], initialStage: 'stepTwo' } } as any;

function database(meta: Record<string, string>): any {
  return {
    withTenant: (_id: string, run: () => unknown) => run(),
    findOne: async (_table: string, where: { key: string }) => (where.key in meta ? { value: meta[where.key] } : null),
  };
}

describe('SiteHoldingPage', () => {
  let directory = '';
  afterEach(async () => { if (directory) await fs.rm(directory, { recursive: true, force: true }); });

  it('starts at the step the theme declares and leaves out a step with no words', async () => {
    const page = await SiteHoldingPage.read(database({}), 'site', theme, variables);
    const now = (opening: { stages: { value: string; current: boolean }[] }) => opening.stages.find((entry) => entry.current)?.value;
    expect(now(page)).toBe('stepTwo');
    expect(page.stages.map((entry) => entry.value)).toEqual(['stepOne', 'stepTwo']);
    expect(now(await SiteHoldingPage.read(database({ [SystemConstants.META_KEY.HOLDING_STAGE]: 'stepOne' }), 'site', theme, variables))).toBe('stepOne');
    expect(now(await SiteHoldingPage.read(database({ [SystemConstants.META_KEY.HOLDING_STAGE]: 'gone' }), 'site', theme, variables))).toBe('stepTwo');
  });

  it("draws the theme's page with the operator's line escaped, and nothing when the theme ships none", async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'holding-'));
    const themes = { getActiveThemeManifest: () => theme, getThemeDirectory: () => directory, getActiveThemeVariables: async () => variables } as any;
    const db = database({ [SystemConstants.META_KEY.HOLDING_MESSAGE]: 'Menu <b>' });
    const site = { id: 'site', primaryHost: 'acme.example.com' } as any;
    expect(await SiteHoldingPage.html(db, themes, site)).toBe('');
    const folder = path.join(directory, 'src/overrides/framework/pages/en');
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'holding-page.html'), '{{ready}}{{site.host}}|{{message}}|{{current.label}}|{{#each stages}}{{#if done}}{{label}}{{/if}}{{/each}}');
    expect(await SiteHoldingPage.html(db, themes, site)).toBe('acme.example.com|Menu &lt;b&gt;|Writing pages|Details received');
    const promised = (at: string) => SiteHoldingPage.html(database({ [SystemConstants.META_KEY.HOLDING_READY_AT]: at, [SystemConstants.META_KEY.DEFAULT_LOCALE]: 'en-GB', [SystemConstants.META_KEY.TIMEZONE]: 'Europe/London' }), themes, site);
    expect(await promised('2099-06-05T23:30:00.000Z')).toContain('Saturday 6 June');
    expect((await promised('2020-06-05T10:00:00.000Z')).startsWith('acme')).toBe(true);
  });
});
