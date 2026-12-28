import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminServices } from '@/lib/admin-services';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { AdminUrlUtils } from '@/lib/url-utils';
import { CollectionEditUtils } from '@/components/collection/collection-edit-utils';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { CollectionEditSubmitError } from '@/components/collection/edit/view/collection-edit-submit-error';
import { CollectionEditSaveMerge } from '@/components/collection/edit/view/collection-edit-save-merge';
import { VersionChangeSummary } from '@fromcode119/core/client';

/**
 * Imperative handlers for the collection edit page (submit, revisions, delete, read-only override),
 * extracted from the former `useCollectionEditPage` + `useCollectionForm` hooks. `self` is the
 * `CollectionEditPageView` instance (typed loosely to avoid a circular import).
 */
export class CollectionEditPageHandlers {
  /** Version History page size. Sent as `limit`, and `offset` is derived from it. */
  private static readonly REVISIONS_PAGE_SIZE = 20;

  /** A version's summary as the reader reads it: a framework code in their language, a typed one as typed. */
  static summaryText(summary: unknown): string {
    const code = VersionChangeSummary.parse(summary);
    if (code) return AdminI18n.t(`collection.revision.summary.${code.kind}`, { version: code.version ?? '' });
    return String(summary ?? '').trim() || '-';
  }

  static context(self: any): { collection: any; resolvedSlug: string; isNew: boolean } {
    const collection = AdminCollectionUtils.resolveCollection(self.props.collections, self.props.pluginSlug, self.props.slug);
    return { collection, resolvedSlug: collection?.slug || self.props.slug, isNew: self.props.id === 'new' };
  }

  static setFieldValue(self: any, name: string, value: any): void {
    self.setState((prev: any) => {
      const fieldErrors = { ...prev.fieldErrors };
      if (fieldErrors[name]) delete fieldErrors[name];
      return { formData: { ...prev.formData, [name]: value }, fieldErrors };
    });
  }

  static handleInputChange(self: any, name: string, value: any): void {
    if (self.state.formData[name] !== value) self.updateState('activeVersionId', null);
    self.touched = true;
    if (name === 'slug') self.updateState('slugManuallyEdited', true);
    CollectionEditPageHandlers.setFieldValue(self, name, value);
  }

  /**
   * A status chosen from the record's ⋯ menu, saved at once. The choice used to change only the form: the
   * page showed nothing new but an "Unsaved changes" bar, and the move (and the email it sends) waited on
   * a Save nobody connected with the menu. The header asks first; this saves the record with the new
   * status. A refused save puts the stored status back, so the menu never shows one that is not saved.
   */
  static async commitStatus(self: any, value: string): Promise<void> {
    const held = self.state.pristineFormData?.status;
    await new Promise<void>((resolve) => self.setState((prev: any) => ({ formData: { ...prev.formData, status: value } }), resolve));
    try {
      await CollectionEditPageHandlers.handleSubmit(self);
    } catch (error) {
      await new Promise<void>((resolve) => self.setState((prev: any) => ({ formData: { ...prev.formData, status: held } }), resolve));
      throw error;
    }
  }

  static handlePatch(self: any, partial: Record<string, any>): void {
    self.touched = true;
    for (const [name, value] of Object.entries(partial || {})) CollectionEditPageHandlers.setFieldValue(self, name, value);
  }

  static onSlugGenerate(self: any, newSlugValue: string): void {
    CollectionEditPageHandlers.setFieldValue(self, 'slug', newSlugValue);
    const fd = self.state.formData;
    if (!fd.customPermalink || fd.customPermalink === fd.slug) CollectionEditPageHandlers.setFieldValue(self, 'customPermalink', newSlugValue);
  }

  /**
   * What travels with the save: the scoped grant, and the field names the API needs to let system
   * fields through its parser. The operator's PASSWORD used to be in here, re-sent in the record body
   * on every single save and bcrypt-compared server-side each time.
   */
  static getReadOnlyOverrideSubmitMetadata(self: any): Record<string, any> {
    const fields = Object.keys(self.state.readOnlyOverrideFields || {}).filter(Boolean);
    if (!fields.length || !self.state.readOnlyOverrideGrant) return {};
    return { _readOnlyOverride: { fields, grant: self.state.readOnlyOverrideGrant } };
  }

  /**
   * A save started by a button or a shortcut, nobody awaiting it. A refused save is already on screen,
   * so its rejection is not left unhandled. A caller that needs to know, the section sheet that stays
   * open on a refusal, awaits {@link handleSubmit} itself.
   */
  static submit(self: any, e?: any, summary?: string): void {
    CollectionEditPageHandlers.handleSubmit(self, e, summary).catch(() => undefined);
  }

  static async handleSubmit(self: any, e?: any, summary?: string): Promise<any> {
    if (e?.preventDefault) e.preventDefault();
    const { collection, resolvedSlug, isNew } = CollectionEditPageHandlers.context(self);
    self.setState({ saving: true, fieldErrors: {} });
    try {
      const base = AdminConstants.ENDPOINTS.COLLECTIONS.BASE;
      const url = isNew ? `${base}/${resolvedSlug}` : `${base}/${resolvedSlug}/${self.state.formData.id}`;
      const submitMetadata = CollectionEditPageHandlers.getReadOnlyOverrideSubmitMetadata(self);
      const formData = isNew ? self.state.formData : await CollectionEditSaveMerge.overCurrent(self.state, collection, () => CollectionEditPageHandlers.reloadSaved(collection, `${url}?locale_mode=raw`));
      const payloadBase = { ...formData, ...(submitMetadata || {}) };
      const normalized = AdminServices.getInstance().entityFormData.normalizeSubmitPayload(collection, payloadBase, { isNew });
      const payload = summary ? { ...normalized, _change_summary: summary } : normalized;
      const result = await (isNew ? AdminApi.post(url, payload) : AdminApi.put(url, payload));
      // What was just persisted becomes the new pristine baseline, so the save bar goes quiet until the
      // operator edits again instead of insisting there is still unsaved work. The record is re-read
      // (as the page loads it) because the server may have changed it — a hook filling a mirrored
      // field, a computed total. Keeping the form's own copy left those stale, and the next save sent
      // the stale value back and was refused as a change to a read-only field.
      const saved = isNew ? null : await CollectionEditPageHandlers.reloadSaved(collection, `${url}?locale_mode=raw`);
      self.setState({
        readOnlyOverrideFields: {},
        readOnlyOverrideGrant: '',
        ...(saved ? { formData: saved, pristineFormData: saved } : { pristineFormData: { ...self.state.formData } }),
        recordReads: (self.state.recordReads || 0) + 1,
      });
      self.announce(AdminI18n.t(isNew ? 'collection.edit.created' : 'collection.edit.updated'));
      if (!isNew) CollectionEditPageHandlers.fetchRevisions(self, 1);
      if (isNew) self.props.router.push(`/${self.props.pluginSlug}/${self.props.slug}/${result.id}`);
      return result;
    } catch (err: any) {
      console.error('Form submission error:', err);
      const { message, perField } = CollectionEditSubmitError.parse(err, collection);
      self.setState({ fieldErrors: perField, status: { type: NotificationType.ERROR, message } });
      throw err;
    } finally {
      self.setState({ saving: false });
    }
  }

  /** The saved record as the page loads it, or null when it cannot be read back (the form keeps its copy). */
  static async reloadSaved(collection: any, url: string): Promise<Record<string, any> | null> {
    try {
      const entry = await AdminApi.get(url);
      if (!entry?.id) return null;
      return AdminServices.getInstance().entityFormData.normalizeLoadedRecord(collection, entry);
    } catch {
      return null;
    }
  }

  /**
   * One page of Version History.
   *
   * Three separate defects lived in the old version of this method:
   *  1. it sent `page=`, which `rest-read-controller.getVersions` IGNORES (it reads only
   *     `limit`/`offset`), so "load more" would have re-appended page 1;
   *  2. `hasNextPage` is never returned by `versioning-service.getVersions`, and the fallback
   *     compared `docs.length === 10` against a `limit=20` request — never true — so the
   *     "Load More History" button NEVER rendered and history was silently capped at 20 revisions;
   *  3. a revision with no recorded author was attributed to "System" and one with no summary was
   *     labelled "Update" — invented entries in an AUDIT TRAIL.
   *
   * The versions endpoint serves rows straight off the raw DB manager, so the payload is snake_case
   * only; the camelCase halves of the old `v.created_at || v.createdAt` reads were dead code.
   */
  static async fetchRevisions(self: any, page: number): Promise<void> {
    // Version history is served to administrators only (the versioning routes are admin-guarded).
    if (!self.props.user?.roles?.includes('admin')) return;
    const { resolvedSlug } = CollectionEditPageHandlers.context(self);
    const limit = CollectionEditPageHandlers.REVISIONS_PAGE_SIZE;
    const offset = (Math.max(1, page) - 1) * limit;
    self.setState({ revisionsLoading: true });
    try {
      const result = await AdminApi.get(`${AdminConstants.ENDPOINTS.VERSIONS.BASE}/${resolvedSlug}/${self.props.id}?limit=${limit}&offset=${offset}`);
      const docs = result.docs || [];
      const mapped = docs.map((v: any) => ({
        id: v.id, version: v.version || 1, date: new Date(v.created_at),
        user: v.updated_by || '-', action: CollectionEditPageHandlers.summaryText(v.change_summary),
        changes: CollectionEditUtils.reviveSerializedRevisionValue(v.version_data || {})
      }));
      self.setState((prev: any) => {
        const revisions = page === 1 ? mapped : [...prev.revisions, ...mapped];
        const total = Number(result.totalDocs);
        return {
          revisions,
          hasMoreRevisions: Number.isFinite(total) ? revisions.length < total : docs.length === limit,
        };
      });
    } catch (err) {
      console.error('Failed to fetch revisions:', err);
    } finally {
      self.setState({ revisionsLoading: false });
    }
  }

  static loadMoreRevisions(self: any): void {
    const next = self.state.revisionPage + 1;
    self.updateState('revisionPage', next);
    CollectionEditPageHandlers.fetchRevisions(self, next);
  }

  static async handleHardRestore(self: any, version: number): Promise<void> {
    const { collection, resolvedSlug } = CollectionEditPageHandlers.context(self);
    if (!confirm(AdminI18n.t('collection.edit.hardRestoreConfirm', { version }))) return;
    self.setState({ restoringPermanently: true });
    try {
      const response = await AdminApi.post(AdminConstants.ENDPOINTS.VERSIONS.RESTORE(resolvedSlug, self.props.id, version), {});
      self.setState({ formData: AdminServices.getInstance().entityFormData.normalizeLoadedRecord(collection, response.data), selectedRevision: null });
      self.announce(AdminI18n.t('collection.edit.hardRestored', { version }));
      CollectionEditPageHandlers.fetchRevisions(self, 1);
    } catch (err: any) {
      console.error('Hard restore failed:', err);
      self.setState({ status: { type: NotificationType.ERROR, message: err.message || AdminI18n.t('collection.edit.restoreFailed') } });
    } finally {
      self.setState({ restoringPermanently: false });
    }
  }

  static getPreviewUrl(self: any): string {
    const { collection } = CollectionEditPageHandlers.context(self);
    if (!collection) return '#';
    return AdminCollectionUtils.generatePreviewUrl(
      AdminUrlUtils.resolvePreviewBaseUrl(self.props.settings, self.state.siteStorefrontUrl),
      self.state.formData, collection, self.props.settings?.permalink_structure, self.state.pluginSettings
    );
  }

  static async handleDelete(self: any): Promise<void> {
    const { resolvedSlug } = CollectionEditPageHandlers.context(self);
    self.setState({ deleting: true });
    try {
      await AdminApi.delete(`${AdminConstants.ENDPOINTS.COLLECTIONS.BASE}/${resolvedSlug}/${self.props.id}`);
      RecordPanels.shared.wrote(); self.abandoned = true;
      self.props.router.push(`/${self.props.pluginSlug}/${self.props.slug}`);
    } catch (err: any) {
      // Refused: the banner says why. It is not a refused SAVE, so the save bar — "Unsaved changes",
      // "Not saved: …" — stays out of it; nothing on the record was edited.
      self.setState({ status: { type: NotificationType.ERROR, message: err.message, deleteRefused: true }, deleting: false, showDeleteConfirm: false });
    }
  }

  static handleReadOnlyOverrideRequest(self: any, target: { name: string; label: string }): void {
    self.updateState('readOnlyOverrideTarget', target);
  }

  static openReadOnlyOverridePasswordPrompt(self: any): void {
    if (!self.state.readOnlyOverrideTarget) return;
    self.setState({ readOnlyOverridePasswordTarget: self.state.readOnlyOverrideTarget, readOnlyOverrideTarget: null });
  }

  /** Every read-only field on this record that MAY be overridden — `'never'` fields are not among them. */
  static overrideableReadOnlyFieldNames(self: any): string[] {
    const { collection } = CollectionEditPageHandlers.context(self);
    return (collection?.fields || [])
      .filter((field: any) => field?.admin?.readOnly
        && field?.admin?.readOnlyOverride !== false
        && field?.admin?.readOnlyOverride !== 'never'
        && field?.admin?.allowReadOnlyOverride !== false)
      .map((field: any) => String(field?.name || ''))
      .filter(Boolean);
  }

  /**
   * Confirming the password once unlocks the WHOLE record, because that is what the operator is
   * actually doing — they came to correct a generated record, and re-typing a password per field
   * taught them to type it without reading the dialog.
   *
   * The password is exchanged for a short-lived scoped grant and then dropped: it is never held in
   * state and never sent again. The grant is scoped to this user, this collection and this record, so
   * it cannot be replayed against another.
   */
  static async handleReadOnlyOverridePasswordConfirm(self: any, password: string): Promise<void> {
    const target = self.state.readOnlyOverridePasswordTarget;
    if (!target) return;
    const { collection, resolvedSlug, isNew } = CollectionEditPageHandlers.context(self);
    self.setState({ readOnlyOverrideVerifying: true });
    try {
      const response = await AdminApi.post(AdminConstants.ENDPOINTS.AUTH.VERIFY_PASSWORD, {
        password,
        purpose: 'read_only_override',
        collectionSlug: collection?.slug || resolvedSlug,
        recordId: isNew ? null : self.props.id,
      });
      const grant = String(response?.grant || '');
      if (!grant) throw new Error('The server did not return an unlock grant.');

      const unlocked: Record<string, true> = {};
      for (const name of CollectionEditPageHandlers.overrideableReadOnlyFieldNames(self)) unlocked[name] = true;
      const count = Object.keys(unlocked).length;

      self.setState({
        readOnlyOverrideGrant: grant,
        readOnlyOverrideFields: unlocked,
        readOnlyOverridePasswordTarget: null,
      });
      self.announce(count > 1 ? AdminI18n.t('collection.edit.unlockedMany', { count }) : AdminI18n.t('collection.edit.unlockedOne', { label: target.label }));
    } catch (err: any) {
      self.setState({ status: { type: NotificationType.ERROR, message: err?.message || AdminI18n.t('collection.edit.passwordFailed') } });
    } finally {
      self.setState({ readOnlyOverrideVerifying: false });
    }
  }
}
