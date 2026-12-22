import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemConstants } from '@fromcode119/core';
import { SiteHoldingPage } from '../src/services/tenants/site-holding-page';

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
    expect(page.stage).toBe('stepTwo');
    expect(page.stages.map((entry) => entry.value)).toEqual(['stepOne', 'stepTwo']);
    expect((await SiteHoldingPage.read(database({ [SystemConstants.META_KEY.HOLDING_STAGE]: 'stepOne' }), 'site', theme, variables)).stage).toBe('stepOne');
    expect((await SiteHoldingPage.read(database({ [SystemConstants.META_KEY.HOLDING_STAGE]: 'gone' }), 'site', theme, variables)).stage).toBe('stepTwo');
  });

  it("draws the theme's page with the operator's line escaped, and nothing when the theme ships none", async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'holding-'));
    const themes = { getActiveThemeManifest: () => theme, getThemeDirectory: () => directory, getActiveThemeVariables: async () => variables } as any;
    const db = database({ [SystemConstants.META_KEY.HOLDING_MESSAGE]: 'Menu <b>' });
    const site = { id: 'site', primaryHost: 'acme.example.com' } as any;
    expect(await SiteHoldingPage.html(db, themes, site)).toBe('');
    const folder = path.join(directory, 'src/overrides/framework/pages/en');
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'holding-page.html'), '{{site.host}}|{{message}}|{{current.label}}|{{#each stages}}{{#if done}}{{label}}{{/if}}{{/each}}');
    expect(await SiteHoldingPage.html(db, themes, site)).toBe('acme.example.com|Menu &lt;b&gt;|Writing pages|Details received');
  });
});
