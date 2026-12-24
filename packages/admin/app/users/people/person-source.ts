import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Where a person came from, in the console's words: the plugin's own name (the api sends it), never its slug. */
export class PersonSource {
  static label(person: { source?: unknown; sourceLabel?: unknown }): string {
    const key = String(person.source ?? '').trim();
    if (!key || key === 'contact') return AdminI18n.t('users.sourceContact');
    if (key === 'self') return AdminI18n.t('sites.signupWorkspace');
    return String(person.sourceLabel || key);
  }
}
