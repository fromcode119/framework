import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * How a role is named on screen. The roles the platform creates by itself are stored in English
 * and are worded in the console's language; a role somebody made, or one of these somebody renamed,
 * is shown exactly as it was written.
 */
export class RoleWords {
  private static readonly CREATED: Readonly<Record<string, { name: string; description: string }>> = {
    admin: { name: 'Administrator', description: 'Full system access' },
    editor: { name: 'Editor', description: 'Content management only' },
    user: { name: 'User', description: 'Standard access' },
    inspector: { name: 'Inspector (read-only)', description: 'Sees everything an administrator sees and cannot change anything. Give it to an account for an inspection, take it away after.' },
  };

  static title(role: any): string {
    return RoleWords.word(role, role?.name, 'roleNames', RoleWords.created(role)?.name) || RoleWords.slugTitle(String(role?.slug ?? ''));
  }

  static purpose(role: any): string {
    return RoleWords.word(role, role?.description, 'rolePurposes', RoleWords.created(role)?.description);
  }

  /** The word for a role where only its slug is known. */
  static slugTitle(slug: string): string {
    return AdminI18n.optional(`users.roleNames.${slug}`) || slug;
  }

  private static created(role: any): { name: string; description: string } | undefined {
    return RoleWords.CREATED[String(role?.slug ?? '')];
  }

  private static word(role: any, value: unknown, words: string, created?: string): string {
    const stored = String(value ?? '');
    if (!stored || created !== stored) return stored;
    return AdminI18n.optional(`users.${words}.${String(role?.slug ?? '')}`) || stored;
  }
}
