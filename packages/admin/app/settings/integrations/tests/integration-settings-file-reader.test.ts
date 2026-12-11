import { describe, expect, it } from 'vitest';
import { IntegrationSettingsFileReader } from '@/app/settings/integrations/integration-settings-file-reader';

const paths = { clientId: 'web.client_id', clientSecret: 'web.client_secret' };

describe('IntegrationSettingsFileReader', () => {
  it('takes every declared value out of the file', () => {
    const text = JSON.stringify({ web: { client_id: 'id-1', client_secret: 'secret-1', project_id: 'p' } });
    expect(IntegrationSettingsFileReader.read(text, paths)).toEqual({ clientId: 'id-1', clientSecret: 'secret-1' });
  });

  it('fills nothing when one value is missing, as with a desktop client file', () => {
    const text = JSON.stringify({ installed: { client_id: 'id-1', client_secret: 'secret-1' } });
    expect(IntegrationSettingsFileReader.read(text, paths)).toBeNull();
  });

  it('fills nothing from a file that is not JSON', () => {
    expect(IntegrationSettingsFileReader.read('-----BEGIN PRIVATE KEY-----', paths)).toBeNull();
  });
});
