/**
 * The site's email keys. Part of `SystemConstants.META_KEY` — spread into `SystemMetaKeys.ALL` — and
 * split out only for size.
 */
export class EmailMetaKeys {
  static readonly ALL = {
    /**
     * The media id of the logo at the top of every email a site sends — the framework's own (sign-up,
     * password reset, security notices) and any plugin's that places `context.email.logoUrl()`. Blank:
     * no logo. Per SITE, set in Settings → General.
     */
    EMAIL_LOGO: 'email_logo',
    /**
     * How far the site's bounce mailbox has been read (`{ uidValidity, lastUid, readAt, error }`),
     * written by the bounce-reading job and shown on the Emails page. Per SITE; not an operator field —
     * the mailbox itself is set in the site's Email integration.
     */
    EMAIL_BOUNCE_CURSOR: 'email_bounce_cursor',
    /** When the administrators were last told that campaigns are paused by the sending limit. Per SITE; written by the retry job. */
    EMAIL_LIMIT_WARNED_AT: 'email_limit_warned_at',
    /**
     * What a site's mail is From while it goes through the platform's mail server: `Name <address>` or a
     * bare address. Empty: the platform's own sender. The mail server still decides which addresses the
     * platform's mailbox may send as; this only says which one to use. Only a platform admin writes it.
     */
    EMAIL_PLATFORM_FROM: 'email_platform_from',
  } as const;
}
