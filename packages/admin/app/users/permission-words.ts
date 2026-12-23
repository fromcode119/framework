import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IPermissionCatalogGroup } from '@/app/users/roles/interfaces/permission-catalog-group.interface';

/**
 * The permission list in the console's language. The api names plugins, their screens and their
 * collections; the framework's own permissions and the sentences around a plugin's are worded here:
 *
 *   users.permissionNames.<name, `:` written as `_`>.label | description
 *   users.permissionWords.<platform|opens|screens|opensAndActs|ownScreens>
 *   users.permissionActions.<read|create|update|delete>
 *
 * A permission the dictionary lacks keeps the text the api sent.
 */
export class PermissionWords {
  private static readonly EVERYTHING = '*';

  static catalog(data: unknown): IPermissionCatalogGroup[] {
    return (Array.isArray(data) ? data as IPermissionCatalogGroup[] : []).map((group) => (group.all
      ? { ...group, permissions: group.permissions.map((permission) => PermissionWords.plugin(group, permission)) }
      : {
        ...group,
        label: PermissionWords.word('platform') || group.label,
        permissions: group.permissions.map((permission) => PermissionWords.framework(permission)),
      }));
  }

  static action(action: string): string {
    return AdminI18n.optional(`users.permissionActions.${action}`) || action;
  }

  private static word(part: string, vars?: Record<string, unknown>): string {
    return AdminI18n.optional(`users.permissionWords.${part}`, vars);
  }

  private static framework(permission: IPermissionCatalogGroup['permissions'][number]): IPermissionCatalogGroup['permissions'][number] {
    const key = permission.name === PermissionWords.EVERYTHING ? 'everything' : permission.name.replace(/:/g, '_');
    const base = `users.permissionNames.${key}`;
    return {
      ...permission,
      label: AdminI18n.optional(`${base}.label`) || permission.label,
      description: AdminI18n.optional(`${base}.description`) || permission.description,
    };
  }

  private static plugin(group: IPermissionCatalogGroup, permission: IPermissionCatalogGroup['permissions'][number]): IPermissionCatalogGroup['permissions'][number] {
    const screens = (permission.screens || []).join(', ');
    if (permission.name !== `${group.key}:manage`) {
      return { ...permission, description: PermissionWords.word('opens', { screens }) || permission.description };
    }
    return {
      ...permission,
      label: PermissionWords.word('screens', { plugin: group.label }) || permission.label,
      description: PermissionWords.word(screens ? 'opensAndActs' : 'ownScreens', { screens, plugin: group.label }) || permission.description,
    };
  }
}
