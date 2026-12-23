import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Where a person came from, in the console's words: the plugin's own menu name, never its slug. */
export class PersonSource {
  static label(source: unknown, menuItems: any[] | undefined): string {
    const key = String(source ?? '').trim();
    if (!key || key === 'contact') return AdminI18n.t('users.sourceContact');
    if (key === 'self') return AdminI18n.t('sites.signupWorkspace');
    const entries = (menuItems ?? []).flatMap((item) => [...(item?.children ?? []), item]);
    return String(entries.find((item) => item?.pluginSlug === key)?.pluginLabel || key);
  }
}
