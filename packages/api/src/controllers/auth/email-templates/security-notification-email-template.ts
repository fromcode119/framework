import { AuthEmailTemplateRenderService } from '@api/controllers/auth/email-templates/auth-email-template-render-service';
import { IAuthEmailCommonData } from '@api/controllers/auth/interfaces/auth-email-common-data.interface';
import { RequestContextUtils, SiteClockAccess, UserAgentDeviceUtils } from '@fromcode119/core';
import { SecurityNotificationEvent } from '@api/controllers/auth/enums/security-notification-event.enum';

/**
 * "Something changed on your account." The sender names WHAT happened and the facts it knows; the
 * template — in the reader's language, a theme's copy first — writes the subject, the sentence and the
 * lines. They used to be English sentences built in code, so every site sent them in English.
 */
export class SecurityNotificationEmailTemplate {
  static async build(options: IAuthEmailCommonData & {
    event: SecurityNotificationEvent;
    facts: { ipAddress?: string; userAgent?: string; newEmail?: string; previousEmail?: string };
  }): Promise<{ subject: string; text: string; html: string }> {
    const now = new Date();
    let time = now.toISOString();
    const clock = await SiteClockAccess.read(RequestContextUtils.getTenantId());
    try {
      // On the site's own clock, with the zone named: the reader compares it with when they signed in.
      time = now.toLocaleString(clock.language || options.locale || undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: clock.hourCycle === 'h12' ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: clock.hourCycle, timeZone: clock.timeZone, timeZoneName: 'short' });
    } catch {
      // An unknown locale tag keeps the ISO time rather than losing the line.
    }
    return AuthEmailTemplateRenderService.renderEmail('security-notification', {
      ...options,
      // `event.passwordChanged` etc. — one flag per event, so a template can branch without helpers.
      event: { name: options.event.value, [options.event.value]: true },
      // `facts.device` is what a person reads ("Chrome", "macOS"); the raw header stays in
      // `facts.userAgent` for a client the parser does not recognise.
      facts: {
        ...options.facts,
        device: SecurityNotificationEmailTemplate.device(options.facts.userAgent),
        time,
        timeIso: now.toISOString(),
      },
    }, options.locale);
  }

  /** `known` and `both` let a template join the two names in its own words without helpers. */
  private static device(userAgent: unknown): { browser: string; os: string; known: boolean; both: boolean } {
    const browser = UserAgentDeviceUtils.browser(userAgent);
    const os = UserAgentDeviceUtils.os(userAgent);
    return { browser, os, known: Boolean(browser || os), both: Boolean(browser && os) };
  }
}
