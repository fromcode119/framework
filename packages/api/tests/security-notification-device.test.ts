import { describe, expect, it } from 'vitest';
import { SecurityNotificationEmailTemplate } from '@api/controllers/auth/email-templates/security-notification-email-template';
import { SecurityNotificationEvent } from '@api/controllers/auth/enums/security-notification-event.enum';

const common = { appName: 'Example', logoUrl: '', user: { firstName: 'Maria', email: 'maria@example.com' }, theme: {} };
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36';

describe('security notification device line', () => {
  it('writes the browser and the system instead of the raw header', async () => {
    const email = await SecurityNotificationEmailTemplate.build({ ...common, locale: 'en', event: SecurityNotificationEvent.NEW_LOGIN, facts: { userAgent: MAC_CHROME } });
    expect(email.text).toContain('Device: Chrome on macOS');
    expect(email.html).toContain('Chrome on macOS');
    expect(email.text).not.toContain('Mozilla/5.0');
  });

  it('joins them in the reader language', async () => {
    const email = await SecurityNotificationEmailTemplate.build({ ...common, locale: 'bg', event: SecurityNotificationEvent.NEW_LOGIN, facts: { userAgent: MAC_CHROME } });
    expect(email.text).toContain('Устройство: Chrome, macOS');
  });

  it('keeps the raw header for a client it does not recognise', async () => {
    const email = await SecurityNotificationEmailTemplate.build({ ...common, locale: 'en', event: SecurityNotificationEvent.NEW_LOGIN, facts: { userAgent: 'okhttp/4.9.2' } });
    expect(email.text).toContain('User-Agent: okhttp/4.9.2');
    expect(email.text).not.toContain('Device:');
  });
});
