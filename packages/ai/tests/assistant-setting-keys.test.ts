import { SystemConstants } from '@fromcode119/core';
import { describe, expect, it } from 'vitest';
import { AssistantSettingKeys } from '@ai/admin-assistant-runtime/helpers/assistant-setting-keys';

/** The settings table also holds credentials and conversations; what is read goes to an outside model. */
describe('the settings the assistant may reach', () => {
  const { SITE_NAME, PLATFORM_NAME, AUDIT_RETENTION_DAYS, FIREWALL_RULES, ADMIN_URL } = SystemConstants.META_KEY as Record<string, string>;

  it('reads and writes a declared setting of the site', () => {
    expect(AssistantSettingKeys.whyNotRead(SITE_NAME)).toBeNull();
    expect(AssistantSettingKeys.whyNotWrite(PLATFORM_NAME, 'Shop')).toBeNull();
  });

  it('writes only what a page shows, and names what it can write instead', () => {
    expect(AssistantSettingKeys.whyNotWrite(SITE_NAME, 'Shop')).toContain(PLATFORM_NAME);
  });

  it.each(['integration_ai_providers', 'user:1:totp_secret', 'scim:token', 'assistant.session.x', 'made_up'])('neither reads nor writes %s', (key) => {
    expect(AssistantSettingKeys.whyNotRead(key)).toContain('not a setting');
    expect(AssistantSettingKeys.whyNotWrite(key, 'x')).toContain('not a setting');
  });

  it('leaves what guards the platform to its own page', () => {
    for (const key of [AUDIT_RETENTION_DAYS, FIREWALL_RULES, ADMIN_URL].filter(Boolean)) expect(AssistantSettingKeys.whyNotWrite(key, '1')).not.toBeNull();
  });
});
