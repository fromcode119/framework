import { ReactNode } from 'react';
import { bound, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminRuntimeContext } from '@/components/view/admin-runtime-context.client';
import { IAdminRuntimeValue } from '@/components/interfaces/admin-runtime-value.interface';
import { IRecordPanelEntry } from '@/components/record-panel/interfaces/record-panel-entry.interface';
import { CollectionEditRoute } from '@/app/[pluginSlug]/[slug]/[id]/page.client';
import { PersonEditPage } from '@/app/users/people/[id]/page.client';
import { CollectionListUtils } from '@/components/collection/list/utils';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { Kbd } from '@/components/ui/view/kbd.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * One record in the drawer: the record's OWN page, whole, so everything that can be done to it there can
 * be done here. Only its surroundings differ — its address, and where its navigation leads — and those
 * are given to it through the runtime every page reads them from.
 */
export class RecordPanelSheet extends AdminComponent {
  @prop declare entry: IRecordPanelEntry;
  @prop declare isTop: boolean;
  @prop declare canGoBack: boolean;
  @prop declare onBack: () => void;
  @prop declare onClose: () => void;
  @prop declare onLeave: (href: string) => void;
  @prop declare navigate: (href: string, replace: boolean) => void;
  @prop declare guard: (hasUnsaved: (() => boolean) | null) => void;

  /** The same promise for as long as the record is the same one: a new one would load the page again. */
  private params: { path: string; promise: Promise<any> } | null = null;
  private value: { entry: IRecordPanelEntry; runtime: IAdminRuntimeValue; panel: IAdminRuntimeValue } | null = null;

  private get routeParams(): Promise<any> {
    if (this.params?.path !== this.entry.path) this.params = { path: this.entry.path, promise: Promise.resolve(this.entry.params) };
    return this.params.promise;
  }

  @bound private push(href: string): void { this.navigate(href, false); }
  @bound private replace(href: string): void { this.navigate(href, true); }
  @bound private leave(): void { this.onLeave(this.entry.href); }
  @bound private askGuard(hasUnsaved: (() => boolean) | null): void { this.guard(hasUnsaved); }

  private get panelRuntime(): IAdminRuntimeValue {
    const runtime = this.runtime;
    if (this.value?.runtime !== runtime || this.value.entry.href !== this.entry.href) {
      this.value = { entry: this.entry, runtime, panel: {
        ...runtime,
        pathname: this.entry.path,
        params: this.entry.params,
        router: { ...runtime.router, push: this.push, replace: this.replace, back: this.onBack },
        panel: { search: this.entry.search, guard: this.askGuard },
      } };
    }
    return this.value.panel;
  }

  private get title(): string {
    if (this.entry.isPerson) return AdminI18n.t('collection.edit.linkedPerson');
    const { pluginSlug, slug } = this.entry.params;
    return CollectionListUtils.resolveCollectionSingularLabel(AdminCollectionUtils.resolveCollection(this.collections, pluginSlug, slug), slug);
  }

  render(): ReactNode {
    const sheet = AdminClass.of('sheet');
    const full = AdminI18n.t('collection.edit.panel.openFull');
    return this.portal(
      <div className={`${sheet} ${sheet}--record`} data-state="open" data-under={this.isTop ? undefined : 'true'} role="dialog" aria-modal={this.isTop || undefined} aria-hidden={this.isTop ? undefined : true} aria-label={this.title}>
        <div className={`${sheet}__backdrop`} onClick={this.onClose} />
        <div className={`${sheet}__panel`}>
          <div className={`${sheet}__head`}>
            {this.canGoBack ? (
              <button type="button" className={`${sheet}__close`} onClick={this.onBack} aria-label={AdminI18n.t('common.back')} title={AdminI18n.t('common.back')}>
                <FrameworkIcons.Left size={18} />
              </button>
            ) : null}
            <div className={`${sheet}__heading`}><h2 className={`${sheet}__title`}>{this.title}</h2></div>
            <button type="button" className={`${sheet}__close`} onClick={this.leave} aria-label={full} title={full}>
              <FrameworkIcons.External size={16} />
            </button>
            <Kbd className={`${sheet}__esc`}>{AdminI18n.t('common.escKey')}</Kbd>
            <button type="button" className={`${sheet}__close`} onClick={this.onClose} aria-label={AdminI18n.t('common.close')}>
              <FrameworkIcons.Close size={18} />
            </button>
          </div>
          <div className={`${sheet}__body`}>
            <AdminRuntimeContext.context.Provider value={this.panelRuntime}>
              {this.entry.isPerson ? <PersonEditPage params={this.routeParams} /> : <CollectionEditRoute key={this.entry.path} params={this.routeParams} />}
            </AdminRuntimeContext.context.Provider>
          </div>
        </div>
      </div>,
    );
  }
}
