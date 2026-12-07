import { ReactNode } from 'react';
import { bound } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Select } from '@/components/ui/view/select.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SiteFormValues } from '@/app/sites/site-form-values';
import { SiteInventory } from '@/lib/tenants/site-inventory';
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
  /** The form's values: its hosts (primary first), their chosen roles, the extensions the site runs and the host -> extension bindings. */
  values: SiteFormValues;
  /** Names the extensions in the select; without it (the detail page) the slug is the name. */
  inventory?: SiteInventory;
  onChange: (patch: Partial<SiteFormValues>) => void;
}> {
  private get roles(): Record<string, string> { return this.props.values.hostRoles; }
  private get bindings(): Record<string, string> { return this.props.values.hostPlugins; }
  private get isWorkspace(): boolean { return this.props.values.isWorkspace; }

  /** The default is offered as a real choice, so picking it back is possible and says what it means. */
  private options(isPrimary: boolean): Array<{ value: string; label: string }> {
    const fallback = this.isWorkspace ? AdminI18n.t('sites.adminConsole') : AdminI18n.t('sites.storefront');
    return [
      { value: '', label: (this.isWorkspace ? AdminI18n.t('sites.defaultForThisWorkspace', { fallback }) : AdminI18n.t('sites.defaultForThisSite', { fallback })) },
      { value: 'storefront', label: AdminI18n.t('sites.storefront') },
      { value: 'admin', label: AdminI18n.t('sites.adminConsole') },
      { value: 'api', label: 'API' },
      // Only an alias can hand its visitors on: the primary host is where they are handed to.
      ...(isPrimary ? [] : [{ value: 'redirect', label: AdminI18n.t('sites.redirectToPrimaryHost') }]),
      // One console address for every workspace this site sells. A site's alias only: the primary host
      // is the site's own address, and a workspace sells nothing.
      ...(isPrimary || this.isWorkspace ? [] : [{ value: 'customer-console', label: AdminI18n.t('sites.customerConsole') }]),
    ];
  }

  @bound private onRole(host: string, value: string): void {
    const next = { ...this.roles };
    // Choosing the default REMOVES the entry rather than writing the default down. A stored value
    // that merely repeats the rule would stop following it the day the site's kind changed.
    if (value) next[host.toLowerCase()] = value; else delete next[host.toLowerCase()];
    // A host that stops being the api has no extension at its root any more.
    const bindings = { ...this.bindings };
    if (value !== 'api') delete bindings[host.toLowerCase()];
    this.props.onChange({ hostRoles: next, hostPlugins: bindings });
  }

  @bound private onBinding(host: string, slug: string): void {
    const bindings = { ...this.bindings };
    if (slug) bindings[host.toLowerCase()] = slug; else delete bindings[host.toLowerCase()];
    this.props.onChange({ hostRoles: this.roles, hostPlugins: bindings });
  }

  /** Every extension the site runs, plus the one already bound even if the site no longer runs it, so a stored choice is never hidden. */
  private extensionOptions(host: string): Array<{ value: string; label: string }> {
    const bound = this.bindings[host.toLowerCase()] ?? '';
    const named = new Map((this.props.inventory?.plugins ?? []).map((plugin) => [plugin.slug, plugin.name] as const));
    const choices = this.props.values.plugins.map((slug) => ({ value: slug, label: named.get(slug) || slug }));
    const known = choices.some((plugin) => plugin.value === bound);
    return [
      { value: '', label: AdminI18n.t('sites.hostRootExtensionNone') },
      ...choices,
      ...(bound && !known ? [{ value: bound, label: bound }] : []),
    ];
  }

  render(): ReactNode {
    const primary = this.props.values.primaryHost.trim().toLowerCase();
    // Case-insensitive and de-duplicated, like the saved map: an alias typed twice, or repeating the
    // primary host, is one host with one role, not two selects that fight over the same entry.
    const hosts = [...new Map([this.props.values.primaryHost, ...this.props.values.aliasList]
      .map((host) => host.trim())
      .filter(Boolean)
      .map((host) => [host.toLowerCase(), host] as const)).values()];
    if (!hosts.length) return null;

    return (
      <div className="fc-site-form__block">
        <span className="fc-site-form__label">{AdminI18n.t('sites.whatEachHostServes')}</span>
        <p className="fc-site-form__hint">
          <AdminRichText k={this.isWorkspace ? 'sites.hostRolesHintWorkspace' : 'sites.hostRolesHintSite'} />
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
                value={this.roles[host.toLowerCase()] ?? ''}
                onChange={(value: string) => this.onRole(host, value)}
                options={this.options(host.toLowerCase() === primary)}
              />
              {this.roles[host.toLowerCase()] === 'api' ? (
                <div className="fc-site-host-roles__extension">
                  <Select
                    label={AdminI18n.t('sites.hostRootExtension')}
                    theme={this.theme}
                    value={this.bindings[host.toLowerCase()] ?? ''}
                    onChange={(value: string) => this.onBinding(host, value)}
                    options={this.extensionOptions(host)}
                  />
                  {this.bindings[host.toLowerCase()] ? <span className="fc-site-form__hint">{AdminI18n.t('sites.hostRootExtensionHint')}</span> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }
}
