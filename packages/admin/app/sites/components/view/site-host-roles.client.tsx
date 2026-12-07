import { ReactNode } from 'react';
import { bound } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Select } from '@/components/ui/view/select.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';

/**
 * What each of this site's hosts answers with.
 *
 * It exists to delete a piece of magic. The gateway used to decide by reading the hostname — a host
 * beginning `api.` went to the api, everything else followed the site's kind — and no screen said
 * so. Name a shop's alias `api.shop.com` and it silently stopped serving the shop; want a dedicated
 * api host and you had to know that one prefix was special.
 *
 * So the point of this control is not that it adds a capability. It is that the answer is now
 * VISIBLE: every host is listed with what it serves, and the default is shown as a default rather
 * than left blank, because "storefront, because this is a site" is a real answer an operator should
 * be able to read without knowing the routing rules.
 */
export class SiteHostRoles extends AdminComponent<{
  /** Every host this site answers on, primary first. */
  hosts: string[];
  /** Which of them is the primary host, so each row can say so. */
  primaryHost: string;
  /** Host -> role, where one has been chosen. */
  roles: Record<string, string>;
  /** The extensions this site runs — what an api host may answer at its root. */
  plugins: Array<{ value: string; label: string }>;
  /** Host -> the extension that api host answers at its root. */
  bindings: Record<string, string>;
  /** A workspace defaults to the console, a site to its storefront. */
  isWorkspace: boolean;
  onChange: (patch: { hostRoles: Record<string, string>; hostPlugins: Record<string, string> }) => void;
}> {
  /** The default is offered as a real choice, so picking it back is possible and says what it means. */
  private options(isPrimary: boolean): Array<{ value: string; label: string }> {
    const fallback = this.props.isWorkspace ? AdminI18n.t('sites.adminConsole') : AdminI18n.t('sites.storefront');
    return [
      { value: '', label: (this.props.isWorkspace ? AdminI18n.t('sites.defaultForThisWorkspace', { fallback }) : AdminI18n.t('sites.defaultForThisSite', { fallback })) },
      { value: 'storefront', label: AdminI18n.t('sites.storefront') },
      { value: 'admin', label: AdminI18n.t('sites.adminConsole') },
      { value: 'api', label: 'API' },
      // Only an alias can hand its visitors on: the primary host is where they are handed to.
      ...(isPrimary ? [] : [{ value: 'redirect', label: AdminI18n.t('sites.redirectToPrimaryHost') }]),
      // One console address for every workspace this site sells. A site's alias only: the primary host
      // is the site's own address, and a workspace sells nothing.
      ...(isPrimary || this.props.isWorkspace ? [] : [{ value: 'customer-console', label: AdminI18n.t('sites.customerConsole') }]),
    ];
  }

  @bound private onRole(host: string, value: string): void {
    const next = { ...this.props.roles };
    // Choosing the default REMOVES the entry rather than writing the default down. A stored value
    // that merely repeats the rule would stop following it the day the site's kind changed.
    if (value) next[host.toLowerCase()] = value; else delete next[host.toLowerCase()];
    // A host that stops being the api has no extension at its root any more.
    const bindings = { ...this.props.bindings };
    if (value !== 'api') delete bindings[host.toLowerCase()];
    this.props.onChange({ hostRoles: next, hostPlugins: bindings });
  }

  @bound private onBinding(host: string, slug: string): void {
    const bindings = { ...this.props.bindings };
    if (slug) bindings[host.toLowerCase()] = slug; else delete bindings[host.toLowerCase()];
    this.props.onChange({ hostRoles: this.props.roles, hostPlugins: bindings });
  }

  /** Every extension the site runs, plus the one already bound even if the site no longer runs it, so a stored choice is never hidden. */
  private extensionOptions(host: string): Array<{ value: string; label: string }> {
    const bound = this.props.bindings[host.toLowerCase()] ?? '';
    const known = this.props.plugins.some((plugin) => plugin.value === bound);
    return [
      { value: '', label: AdminI18n.t('sites.hostRootExtensionNone') },
      ...this.props.plugins,
      ...(bound && !known ? [{ value: bound, label: bound }] : []),
    ];
  }

  render(): ReactNode {
    const primary = this.props.primaryHost.trim().toLowerCase();
    // Case-insensitive and de-duplicated, like the saved map: an alias typed twice, or repeating the
    // primary host, is one host with one role, not two selects that fight over the same entry.
    const hosts = [...new Map(this.props.hosts
      .map((host) => host.trim())
      .filter(Boolean)
      .map((host) => [host.toLowerCase(), host] as const)).values()];
    if (!hosts.length) return null;

    return (
      <div className="fc-site-form__block">
        <span className="fc-site-form__label">{AdminI18n.t('sites.whatEachHostServes')}</span>
        <p className="fc-site-form__hint">
          <AdminRichText k={this.props.isWorkspace ? 'sites.hostRolesHintWorkspace' : 'sites.hostRolesHintSite'} />
        </p>
        {/* Its own full-width block, below the identity grid. As one grid cell it squeezed every
            hostname to a single letter and stretched the row, pushing State / Visible to /
            Environment's controls far below their labels. The name is never truncated: an operator
            has to be able to read WHICH host a select configures. */}
        <ul className="fc-site-host-roles">
          {hosts.map((host) => (
            <li key={host.toLowerCase()} className="fc-site-host-roles__row">
              <span className="fc-site-host-roles__host">
                <span className="fc-site-host-roles__name">{host}</span>
                <span className="fc-site-host-roles__kind">{host.toLowerCase() === primary ? AdminI18n.t('sites.primaryHost') : AdminI18n.t('sites.alias')}</span>
              </span>
              <Select
                theme={this.theme}
                value={this.props.roles[host.toLowerCase()] ?? ''}
                onChange={(value: string) => this.onRole(host, value)}
                options={this.options(host.toLowerCase() === primary)}
              />
              {this.props.roles[host.toLowerCase()] === 'api' ? (
                <div className="fc-site-host-roles__extension">
                  <Select
                    label={AdminI18n.t('sites.hostRootExtension')}
                    theme={this.theme}
                    value={this.props.bindings[host.toLowerCase()] ?? ''}
                    onChange={(value: string) => this.onBinding(host, value)}
                    options={this.extensionOptions(host)}
                  />
                  <span className="fc-site-form__hint">{AdminI18n.t('sites.hostRootExtensionHint')}</span>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }
}
