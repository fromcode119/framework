import { ReactElement } from 'react';
import { AdminLink } from '@/components/view/admin-link.client';
import { state } from '@fromcode119/react-class-components';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { Loader } from '@/components/ui/view/loader.client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { PermissionCatalogGroupCard } from '@/app/users/permissions/components/view/permission-catalog-group-card.client';
import { IPermissionCatalogGroup } from '@/app/users/roles/interfaces/permission-catalog-group.interface';
import { RoleWords } from '@/app/users/role-words';
import { PermissionWords } from '@/app/users/permission-words';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminClass } from '@/lib/admin-class';

/**
 * Every permission a role can hold on this site, and which roles hold each one.
 *
 * Read-only: a permission is not a thing to define. Each is a name some gate checks — the
 * framework's own, or derived from a plugin this site runs (its screens, and each operation on each
 * of its collections). Roles are where they are given out.
 */
export class PermissionsPage extends AdminComponent {
  private mounted = false;

  @state catalog: IPermissionCatalogGroup[] = [];
  @state roles: Array<{ slug: string; name: string; permissions: string[] }> = [];
  @state loading = true;
  /** Set when the list could not be loaded, so an empty page is never passed off as "no permissions". */
  @state loadError = '';

  componentDidMount(): void {
    this.mounted = true;
    void this.load();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async load(): Promise<void> {
    try {
      const [catalog, roles] = await Promise.all([
        AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.PERMISSIONS),
        AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.ROLES),
      ]);
      if (!this.mounted) return;
      this.catalog = PermissionWords.catalog(catalog);
      this.roles = (Array.isArray(roles) ? roles : []).map((role: any) => ({
        slug: String(role.slug),
        name: RoleWords.title(role),
        permissions: Array.isArray(role.permissions) ? role.permissions : [],
      }));
    } catch (error: any) {
      if (this.mounted) this.loadError = error?.message || AdminI18n.t('users.thePermissionListCouldNot');
    } finally {
      if (this.mounted) this.loading = false;
    }
  }

  render(): ReactElement {
    const theme = this.theme;
    if (this.loading) {
      return (
        <div className="flex-1 flex items-center justify-center py-20">
          <Loader label={AdminI18n.t('users.loadingPermissions')} />
        </div>
      );
    }

    const everything = this.roles.filter((role) => role.permissions.includes('*'));
    const scoped = this.roles.filter((role) => !role.permissions.includes('*'));

    return (
      <div className={`w-full flex flex-col animate-in fade-in duration-300 ${AdminClass.of('settings-page')}`}>
        <CompactPageHeader
          theme={theme}
          icon={<FrameworkIcons.Lock size={18} strokeWidth={2} />}
          title={AdminI18n.t('users.permissions')}
          subtitle={AdminI18n.t('users.whatARoleCanBe')}
        />

        <div className="w-full py-6">
          <div className="space-y-6 pb-8">
            {this.loadError ? (
              <div className="fc-scope-notice"><span className="fc-scope-notice__text">{this.loadError}</span></div>
            ) : (
              <div className="fc-scope-notice">
                <span className="fc-scope-notice__text">
                  {AdminI18n.t('users.permissionsIntro')}
                  {everything.length > 0 ? <> {everything.length === 1
                    ? AdminI18n.t('users.holdsEverythingOne', { roles: everything.map((role) => role.name).join(', ') })
                    : AdminI18n.t('users.holdsEverythingMany', { roles: everything.map((role) => role.name).join(', ') })}</> : null}
                  {' '}{AdminI18n.t('users.toGivePermissionsOut')} <AdminLink href={AdminConstants.ROUTES.USERS.ROLE_LIST}>{AdminI18n.t('users.editARole')}</AdminLink>.
                </span>
              </div>
            )}
            {this.catalog.map((group) => (
              <PermissionCatalogGroupCard key={group.key} group={group} roles={scoped} />
            ))}
          </div>
        </div>
      </div>
    );
  }
}
