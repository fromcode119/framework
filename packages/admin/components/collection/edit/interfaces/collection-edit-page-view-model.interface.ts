import { NotificationType } from '@/components/enums/notification-type.enum';

export interface ICollectionEditPageViewModel {
  router: any;
  theme: any;
  settings: any;
  collection: any;
  resolvedSlug: string;
  isNew: boolean;
  pluginSettings: Record<string, any>;
  pluginSettingsSchema: Record<string, any>;
  status: { type: NotificationType; message: string; deleteRefused?: boolean } | null;
  setStatus: (value: { type: NotificationType; message: string } | null) => void;
  deleting: boolean;
  showDeleteConfirm: boolean;
  setShowDeleteConfirm: (value: boolean) => void;
  readOnlyOverrideFields: Record<string, true>;
  readOnlyOverrideGranted: boolean;
  readOnlyOverrideTarget: { name: string; label: string } | null;
  setReadOnlyOverrideTarget: (value: { name: string; label: string } | null) => void;
  readOnlyOverridePasswordTarget: { name: string; label: string } | null;
  setReadOnlyOverridePasswordTarget: (value: { name: string; label: string } | null) => void;
  readOnlyOverrideVerifying: boolean;
  formData: Record<string, any>;
  // Plugin slot/field components are handed this like React's `Dispatch<SetStateAction<...>>` and
  // legitimately call it with an updater function — see the `typeof v === 'function'` check in
  // collection-edit-page-view-model.client.ts.
  setFormData: (value: Record<string, any> | ((prev: Record<string, any>) => Record<string, any>)) => void;
  handleSubmit: (e?: any, summary?: string) => Promise<any>;
  /** Saves the record with a status chosen from its ⋯ menu; a refused save keeps the stored one. */
  commitStatus: (value: string) => Promise<void>;
  /** Reads the saved record again after a field's own action wrote it; see `RecordReloadContext`. */
  reloadRecord: () => Promise<Record<string, any>>;
  /** How many times the saved record has been read again since the page loaded it. */
  recordReads: number;
  saving: boolean;
  fieldErrors: Record<string, string[]>;
  resolvedTitleValue: string;
  /** The field whose value is the record's title — not shown as a row in the first card, since the
      card's head already shows it. */
  titleFieldName?: string;
  slugManuallyEdited: boolean;
  slugWarning: string | null;
  activeTab: string;
  setActiveTab: (value: string) => void;
  selectedRevision: any | null;
  setSelectedRevision: (value: any | null) => void;
  activeVersionId: number | null;
  setActiveVersionId: (value: number | null) => void;
  revisions: any[];
  revisionsLoading: boolean;
  hasMoreRevisions: boolean;
  showOnlyChanges: boolean;
  setShowOnlyChanges: (value: boolean) => void;
  restoringPermanently: boolean;
  changeSummary: string;
  setChangeSummary: (value: string) => void;
  currentRevIndex: number;
  loadMoreRevisions: () => void;
  handleHardRestore: (version: number) => Promise<void>;
  getPreviewUrl: () => string;
  sidebarFieldSections: Array<{ title: string; fields: any[] }>;
  standardMainFieldSections: Array<{ key: string; title?: string; fields: any[]; collapsed?: boolean }>;
  fullWidthMainFieldSections: Array<{ key: string; title?: string; fields: any[]; collapsed?: boolean }>;
  /** The sections holding fields the record does not draw, one "More" row each (CollectionEditRecordMore). */
  moreSections: Array<{ key: string; title: string; count: number; fields: any[] }>;
  /** Sections opened from the foot; drawn there, not at the place the collection declares. */
  footSections: Array<{ key: string; title?: string; fields: any[] }>;
  /** The sections the address opened in place (`?section=a,b`), the history among them; none at first. */
  openedSections: string[];
  handleInputChange: (name: string, value: any) => void;
  handlePatch: (partial: Record<string, any>) => void;
  handleDelete: () => Promise<void>;
  handleReadOnlyOverrideRequest: (target: { name: string; label: string }) => void;
  openReadOnlyOverridePasswordPrompt: () => void;
  handleReadOnlyOverridePasswordConfirm: (password: string) => Promise<void>;
  hasDisablePermalink: boolean;
  showPreview: boolean;
  showPermalink: boolean;
  isFullWidth: boolean;
  hideFooter: boolean;
  /** Whether the form differs from the loaded/last-saved record — drives the save bar's claim. */
  isDirty: boolean;
  hasSidebarFields: boolean;
  renderSidebar: boolean;
  hasBuiltInSidebarContent: boolean;
  statusOptions: any[];
  currentStatusValue: string;
  /** The status option's label, for the header badge; '' when the record has no status. */
  currentStatusLabel: string;
  /** The status option's declared tone, coloring the header badge's dot. */
  currentStatusTone: string;
}
