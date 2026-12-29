import { ReactNode } from 'react';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { EmailStatusBadge } from '@/app/emails/email-status-badge';
import { EmailNames } from '@/app/emails/email-names';

/** The email log as table columns: what happened, when, to whom, what it was and who sent it. */
export class EmailColumns {
  /** `sites` adds which site a message was sent for: the platform's list holds the mail of all of them. */
  static all(names: EmailNames = EmailNames.EMPTY, sites = false): Array<{ header: string; id: string; className?: string; accessor: (row: any) => ReactNode }> {
    return [
      { header: AdminI18n.t('emails.columns.status'), id: 'status', accessor: (row) => <EmailStatusBadge status={String(row.status)} /> },
      { header: AdminI18n.t('emails.columns.sentAt'), id: 'sentAt', accessor: (row) => EmailColumns.time(row.createdAt, sites) },
      { header: AdminI18n.t('emails.columns.to'), id: 'to', accessor: (row) => <span className="fc-dt-strong">{row.to}</span> },
      { header: AdminI18n.t('emails.columns.subject'), id: 'subject', className: 'fc-dt-fill fc-dt-wrap', accessor: (row) => EmailColumns.subject(row, names) },
      ...(sites ? [{ header: AdminI18n.t('shell.site.site'), id: 'site', accessor: (row: any) => row.site || AdminI18n.t('emails.platform') }] : []),
      { header: AdminI18n.t('emails.columns.sender'), id: 'sender', accessor: (row) => names.sender(row.sender) },
    ];
  }

  /** The subject over the email it was sent from: a column of its own pushed the sender off a laptop's screen. */
  private static subject(row: any, names: EmailNames): ReactNode {
    const template = row.template ? names.template(row.template) : null;
    if (!template || template === row.subject) return row.subject;
    return <span className="fc-dt-lines"><span>{row.subject}</span><span className="fc-dt-quiet">{template}</span></span>;
  }

  /** `zoned` names the clock: the platform keeps its own, so one email reads an hour apart here and on its site. */
  static time(value: unknown, zoned = false): string {
    if (!value) return '';
    const parts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
    return new Date(String(value)).toLocaleString(AdminI18n.locale, zoned ? { ...parts, timeZoneName: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });
  }
}
