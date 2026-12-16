import { PluginSettingsSubmission } from '@/components/plugins/plugin-settings-submission';

/**
 * A saved secret is never sent to the browser, so its box is blank. Saving anything else on the page
 * must leave it out: the server reads an empty value as "remove this secret".
 */
describe('saving settings beside a stored secret', () => {
  it('leaves out the blank box of a saved secret, and still sends an ordinary field cleared', () => {
    const settings = { appSecret: '', host: '', name: 'shop', newSecret: 'typed' };
    expect(PluginSettingsSubmission.of(settings, new Set(['appSecret']))).toEqual({ host: '', name: 'shop', newSecret: 'typed' });
  });
});
