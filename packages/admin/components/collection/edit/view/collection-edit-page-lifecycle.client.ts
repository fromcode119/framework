import { CollectionEditStartingValues } from '@/components/collection/edit/view/collection-edit-starting-values.client';
import { SiteStorefrontClient } from '@/lib/tenants/site-storefront-client';
import { NotificationType } from '@/components/enums/notification-type.enum';

import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminServices } from '@/lib/admin-services';
import { AdminCollectionUtils } from '@/lib/collection-utils';

import { CollectionEditUtils } from '@/components/collection/collection-edit-utils';
import { CollectionEditDirtyState } from '@/components/collection/edit/view/collection-edit-dirty-state.client';
import { AdminSlug } from '@/lib/i18n/admin-slug';
import { CollectionEditDerivations } from '@/components/collection/edit/view/collection-edit-derivations.client';
import { CollectionEditPageHandlers } from '@/components/collection/edit/view/collection-edit-page-handlers.client';
import { CollectionEditRecordReload } from '@/components/collection/edit/view/collection-edit-record-reload.client';
import { UnsavedWork } from '@/lib/unsaved-work/unsaved-work';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Effect/lifecycle logic for the collection edit page, extracted from the former
 * `useCollectionEditPage` + `useSlugGeneration` + `useSlugValidation` hooks. Each effect is guarded by
 * a signature key (stored on `self.effectKeys`) so it runs exactly when its old useEffect dependency
 * array would have changed — making re-runs idempotent and loop-free. `self` is the
 * `CollectionEditPageView` instance, typed loosely to avoid a circular import.
 */
export class CollectionEditPageLifecycle {
  static onMount(self: any): void {
    self.onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        // One record is worked on at a time: the one on top.
        if (!CollectionEditPageLifecycle.isOnTop(self)) { e.preventDefault(); return; }
        e.preventDefault();
        CollectionEditPageHandlers.submit(self, new Event('submit'), self.state.changeSummary);
        self.updateState('changeSummary', '');
      }
    };
    window.addEventListener('keydown', self.onKeyDown);
    // Something saved in the panel over this record can show on it: an invoice issued, a parcel sent.
    self.stopHearing = RecordPanels.shared.onWrite(() => { if (!CollectionEditPageLifecycle.isOnTop(self)) void CollectionEditRecordReload.reload(self); });
    self.panelGuard = self.props.panel?.guard;
    self.panelGuard?.(() => self.touched || CollectionEditPageLifecycle.isChanged(self));
    // Without a panel this is the page itself, and leaving the page asks (UnsavedWork).
    if (!self.props.panel) self.releaseHold = UnsavedWork.shared.hold(() => !self.abandoned && (self.props.id === 'new' ? self.touched : CollectionEditPageLifecycle.isChanged(self)));
    SiteStorefrontClient.current().then((siteStorefrontUrl) => self.setState({ siteStorefrontUrl }));
    CollectionEditPageLifecycle.run(self);
  }

  static onUnmount(self: any): void {
    if (self.onKeyDown) window.removeEventListener('keydown', self.onKeyDown);
    if (self.slugValidationTimer) clearTimeout(self.slugValidationTimer);
    self.stopHearing?.();
    self.panelGuard?.(null);
    self.releaseHold?.();
  }

  /** A saved record whose form differs from what was read. */
  private static isChanged(self: any): boolean {
    return self.props.id !== 'new' && CollectionEditDirtyState.isDirty(self.state.formData, self.state.pristineFormData, false);
  }

  /** Whether this record is the one being worked on, and not one the panel lies over. */
  private static isOnTop(self: any): boolean {
    return RecordPanels.shared.isTop(self.props.panel ? `/${self.props.pluginSlug}/${self.props.slug}/${self.props.id}` : null);
  }

  static run(self: any): void {
    const collection = AdminCollectionUtils.resolveCollection(self.props.collections, self.props.pluginSlug, self.props.slug);
    const resolvedSlug = collection?.slug || self.props.slug;
    const isNew = self.props.id === 'new';
    const duplicateFromId = isNew ? String(self.props.searchParams.get('duplicateFrom') || '').trim() : '';

    CollectionEditPageLifecycle.ensureDataLoaded(self, { collection, resolvedSlug, isNew, duplicateFromId });
    CollectionEditPageLifecycle.guard(self, 'override', `${self.props.id}|${isNew}|${resolvedSlug}`, () =>
      self.setState({ readOnlyOverrideFields: {}, readOnlyOverrideGrant: '', readOnlyOverrideTarget: null, readOnlyOverridePasswordTarget: null }));
    CollectionEditPageLifecycle.guard(self, 'pluginSettings', String(collection?.pluginSlug || ''), () => {
      // Plugin settings are an administrators' route; anyone else would only collect a refusal.
      if (!collection?.pluginSlug || !self.props.user?.roles?.includes('admin')) return;
      AdminApi.get(`${AdminConstants.ENDPOINTS.PLUGINS.BASE}/${collection.pluginSlug}/settings`)
        .then((res) => self.updateState('pluginSettings', res?.settings?.settings ?? res?.settings ?? res ?? {}))
        .catch((err) => console.error('Failed to load plugin settings:', err));
      // The SCHEMA as well as the values: a field's provenance line names the setting it inherits from,
      // and that name must come from the schema rather than being repeated in the field's own rule.
      AdminApi.get(`${AdminConstants.ENDPOINTS.PLUGINS.BASE}/${collection.pluginSlug}/settings/schema`)
        .then((res) => self.updateState('pluginSettingsSchema', res?.schema ?? res ?? {}))
        // 404 is how the route says this plugin declares no settings: there is no schema to name, not a failure.
        .catch((err) => { if (err?.status !== 404) console.error('Failed to load plugin settings schema:', err); });
    });
    CollectionEditPageLifecycle.runSlugGeneration(self, isNew);
    CollectionEditPageLifecycle.runSlugValidation(self, resolvedSlug, isNew);
  }

  private static guard(self: any, key: string, signature: string, run: () => void): void {
    if (!self.effectKeys) self.effectKeys = {};
    if (self.effectKeys[key] === signature) return;
    self.effectKeys[key] = signature;
    run();
  }

  private static ensureDataLoaded(self: any, ctx: { collection: any; resolvedSlug: string; isNew: boolean; duplicateFromId: string }): void {
    const { collection, resolvedSlug, isNew, duplicateFromId } = ctx;
    const signature = `${isNew}|${duplicateFromId}|${resolvedSlug}|${self.props.id}|${Boolean(collection)}`;
    CollectionEditPageLifecycle.guard(self, 'dataLoad', signature, () => {
      const services = AdminServices.getInstance();
      const base = AdminConstants.ENDPOINTS.COLLECTIONS.BASE;
      const token = (self.dataLoadToken = (self.dataLoadToken || 0) + 1);
      const fresh = () => token === self.dataLoadToken;

      if (!collection) { if (isNew && !duplicateFromId && !CollectionEditStartingValues.given(self.props.searchParams)) self.updateState('loading', false); return; }
      if (isNew && !duplicateFromId) {
        const given = CollectionEditStartingValues.read(collection, self.props.searchParams);
        if (Object.keys(given).length) self.setState({ formData: { ...self.state.formData, ...given } });
        self.updateState('loading', false);
        return;
      }

      self.updateState('loading', true);
      if (isNew) {
        AdminApi.get(`${base}/${resolvedSlug}/${duplicateFromId}?locale_mode=raw`)
          .then((entryData: any) => {
            if (!fresh()) return;
            self.setState({ formData: services.entityFormData.normalizeLoadedRecord(collection, CollectionEditUtils.buildDuplicateFormData(entryData, collection?.fields || [])), loading: false });
            self.announce(AdminI18n.t('collection.edit.duplicateLoaded'));
          })
          .catch((err: any) => { if (fresh()) self.setState({ status: { type: NotificationType.ERROR, message: err?.message || AdminI18n.t('collection.edit.duplicateFailed') }, loading: false }); });
        return;
      }
      AdminApi.get(`${base}/${resolvedSlug}/${self.props.id}?locale_mode=raw`)
        .then((entryData: any) => {
          if (!fresh()) return;
          // The SAME normalized object seeds both, so a just-loaded record is byte-for-byte pristine and
          // the save bar reports no unsaved changes until something actually edits a value.
          const loaded = services.entityFormData.normalizeLoadedRecord(collection, entryData);
          self.setState({ formData: loaded, pristineFormData: loaded, loadFailed: false });
          if (entryData.slug) self.updateState('slugManuallyEdited', true);
          CollectionEditPageHandlers.fetchRevisions(self, 1);
          self.updateState('loading', false);
        })
        // A record that did not load is not a record: the page says so instead of drawing an empty form
        // with a Save button under it.
        .catch(() => { if (fresh()) self.setState({ loadFailed: true, loading: false }); });
    });
  }

  private static runSlugGeneration(self: any, isNew: boolean): void {
    const { sourceValue = '', preferredLocale } = CollectionEditDerivations.build(self);
    CollectionEditPageLifecycle.guard(self, 'slugSource', String(sourceValue), () => {
      if (isNew && !self.state.slugManuallyEdited && sourceValue) {
        CollectionEditPageHandlers.onSlugGenerate(self, AdminSlug.fromTitle(String(sourceValue), preferredLocale));
      }
    });
  }

  private static runSlugValidation(self: any, resolvedSlug: string, isNew: boolean): void {
    const slug = self.state.formData.slug;
    CollectionEditPageLifecycle.guard(self, 'slugValidate', `${slug}|${resolvedSlug}|${self.props.id}|${isNew}`, () => {
      if (self.slugValidationTimer) clearTimeout(self.slugValidationTimer);
      if (!slug || !resolvedSlug) { self.updateState('slugWarning', null); return; }
      self.slugValidationTimer = setTimeout(async () => {
        try {
          const query = `?slug=${encodeURIComponent(slug)}&limit=10`;
          const response = await AdminApi.get(`${AdminConstants.ENDPOINTS.COLLECTIONS.BASE}/${resolvedSlug}${query}`);
          const results = response.docs || [];
          if (Array.isArray(results) && results.length > 0) {
            const duplicate = results.find((item: any) => isNew || String(item.id) !== String(self.props.id));
            self.updateState('slugWarning', duplicate ? AdminI18n.t('collection.edit.slugTaken', { name: duplicate.name || duplicate.title || duplicate.id }) : null);
          } else {
            self.updateState('slugWarning', null);
          }
        } catch (err) {
          // Silent fail for validation helper
        }
      }, 500);
    });
  }
}
