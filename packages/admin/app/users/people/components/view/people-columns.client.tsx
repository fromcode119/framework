import { ThemeMode } from '@fromcode119/core/client';
import { FrameworkIcons } from '@fromcode119/react';
import { IPerson } from '@/app/users/people/interfaces/person.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class PeopleColumns {
  static build(theme: ThemeMode, displayName: (p: IPerson) => string): any[] {
    return [
    {
      header: AdminI18n.t('users.person2'), id: 'person',
      accessor: (p: IPerson) => (
        <div>
          <div className={`font-medium tracking-tight fc-tone-text`}>{displayName(p)}</div>
          <div className="fc-size-xs font-medium tracking-tight fc-tone-muted flex items-center gap-1 opacity-70">
            <FrameworkIcons.Mail size={12} /> {p.email || '—'}{p.phone ? ` · ${p.phone}` : ''}
          </div>
        </div>
      ),
    },
    {
      header: AdminI18n.t('users.loginAccount'), id: 'linked',
      accessor: (p: IPerson) => (p.userId != null && p.userId !== '')
        ? <span className="font-medium fc-tone-success fc-size-xs tracking-tight flex items-center gap-1"><FrameworkIcons.UserCheck size={14} /> {AdminI18n.t('users.linkedToUser', { id: p.userId })}</span>
        : <span className="font-medium fc-tone-muted fc-size-xs tracking-tight">{AdminI18n.t('users.noAccount')}</span>,
    },
    {
      header: AdminI18n.t('users.added'), id: 'createdAt',
      accessor: (p: IPerson) => (
        <div className="flex items-center gap-2 font-medium fc-size-xs tracking-tight fc-tone-muted">
          <FrameworkIcons.Calendar size={14} className="opacity-50" />
          {p.createdAt ? new Date(p.createdAt).toLocaleDateString(AdminI18n.locale) : '—'}
        </div>
      ),
    },
    ];
  }
}
