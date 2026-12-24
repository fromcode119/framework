import { ICollectionPublicListing } from '@core/collections/interfaces/collection-public-listing.interface';
import { IIndexWhere } from '@core/collections/interfaces/index-where.interface';
import { CollectionKind } from '@core/enums/collection-kind.enum';
import { IAccess } from '@core/interfaces/access.interface';
import { IField } from '@core/interfaces/field.interface';
import { ICollectionArchive } from '@core/collections/interfaces/collection-archive.interface';
import { ICollectionProtection } from '@core/collections/interfaces/collection-protection.interface';
import { ICollectionListView } from '@core/collections/interfaces/collection-list-view.interface';
import { ICollectionRecordStepCondition } from '@core/collections/interfaces/collection-record-step-condition.interface';
import { ICollectionRecordView } from '@core/collections/interfaces/collection-record-view.interface';
import { ICollectionPublicContent } from '@core/collections/interfaces/collection-public-content.interface';


export interface ICollection {
  slug: string;
  pluginSlug?: string; // Automatically populated by framework
  shortSlug?: string;  // Automatically populated by framework
  unprefixedSlug?: string; // Automatically populated by framework (the original plugin-provided slug)
  displayName?: string;
  /**
   * Collection kind. A plugin declares this as a raw literal (`type: 'list' as const`) in its static
   * collection data, and the framework normalizes it with `CollectionKind.resolve()` — so the boundary
   * accepts the string and the resolved value is the Enum. Requiring the Enum here made every plugin
   * collection unassignable while nothing in the framework ever compared against it.
   */
  type?: CollectionKind | string;
  tableName?: string; // Optional: specify a different table name
  primaryKey?: string; // Optional: default is 'id'
  timestamps?: boolean; // Optional: default is true
  versions?: boolean;   // Optional: enable versioning
  workflow?: boolean;   // Optional: enable draft/review/publish workflow
  priority?: number;    // Optional: for sorting in the menu
  system?: boolean;      // Optional: mark as system collection
  /**
   * `false` declares that no page is built from this collection's rows — a log, a sync status, a
   * queue, analytics events. A write to it then leaves the site's content revision alone, so the
   * pages and answers kept for that revision stay valid. Left out, every write moves the revision:
   * over-invalidating is the safe default, and only the collection's owner can say otherwise.
   */
  affectsPages?: boolean;
  /**
   * Declares this collection as the provider of a named entity (`'order'`, `'product'`), so other
   * plugins can point a relationship at it with `relationToEntity` without naming this plugin or its
   * collection. The key is shared vocabulary owned by nobody, like `email`.
   */
  entity?: string;
  /** Records a visitor opens at an address of their own. See {@link ICollectionPublicContent}. */
  publicContent?: ICollectionPublicContent;
  /** Records carry a Visibility the framework applies to visitors' reads. See {@link ICollectionPublicListing}. */
  publicListing?: ICollectionPublicListing;
  /** Records can be archived and restored instead of deleted. See {@link ICollectionArchive}. */
  archive?: ICollectionArchive;
  /** Rows the database keeps as written. See {@link ICollectionProtection}. */
  protect?: ICollectionProtection;
  fields: IField[];
  /**
   * Indexes the platform CREATES on this collection's own table (idempotent, by name) — no
   * `database:schema` capability is involved, a plugin only ever indexes its own collections.
   *
   * - `fields`: one or more field names, in index order (a composite index is just several).
   * - `unique: true`: enforced PER SITE — `tenant_id` is put first on a multi-site deployment, so two
   *   sites may hold the same key. If the table already holds duplicates the index is skipped, the
   *   conflicting key groups are logged, and no row is touched.
   * - `where`: makes it a PARTIAL index over the rows that match every entry. A value is a scalar
   *   (equals), `null` (IS NULL), or `{ not: scalar | null }`. Not available on MySQL.
   * - `name`: optional; defaults to `<table>_<columns>_idx`.
   */
  indexes?: {
    name?: string;
    fields: string[];
    unique?: boolean;
    where?: IIndexWhere;
  }[];
  inputAliases?: {
    field: string;
    from: string[];
  }[];
  derivedFields?: {
    name: string;
    dependsOn?: string[];
    readOnly?: boolean;
  }[];
  api?: {
    create?: boolean;
    read?: boolean;
    update?: boolean;
    delete?: boolean;
  };
  adminLayout?: {
    sections?: {
      name: string;
      label: string;
      description?: string;
    }[];
    tabs?: {
      name: string;
      label: string;
      icon?: string;
    }[];
  };
  /**
   * Who may do what. A function decides per request (a row constraint, or true/false); a plain `true` or
   * `false` is the same answer for every request, given without asking anyone — for an isolated plugin,
   * without a call into its process on every read. `false` still lets administrators through.
   */
  access?: {
    create?: IAccess | boolean;
    read?: IAccess | boolean;
    update?: IAccess | boolean;
    delete?: IAccess | boolean;
  };
  hooks?: {
    beforeChange?: any[];
    afterChange?: any[];
    beforeDelete?: any[];
    afterDelete?: any[];
  };
  admin?: {
    useAsTitle?: string;
    /** The field holding the email of the person a record is. Set, its page shows what names that email. */
    personField?: string;
    /** The heading of a new record ("New customer"); without it one is made from the collection's name. */
    createTitle?: string;
    /**
     * The operator cannot add rows here. Set together with `disableEdit` it says this collection is
     * a record of what HAPPENED — an event log, a consent record, a visitor session — rather than
     * something anyone manages. Collections have declared it for a long time; it is written down
     * here because the framework now READS it: a summary that named the biggest kinds would
     * otherwise be all telemetry and bury the handful a reader recognises.
     */
    disableCreate?: boolean;
    /**
     * Declares this collection's records as a SUBJECT other plugins can contribute records about, and
     * turns on the related-records panel on the edit page.
     *
     * `kind` is an opaque string the declaring plugin owns. `keys` maps a CORRELATION KEY NAME — shared
     * vocabulary like `orderNumber`, the same way `email` is shared — to the field on this record that
     * carries it. The framework interprets neither: it hands them to whichever providers declared they
     * understand one of those key names, so a transaction, a shipment and a scheduled job can appear on
     * an order without the admin, or any of those plugins, knowing what an order is.
     */
    recordLinks?: {
      kind: string;
      keys: Record<string, string>;
      title?: string;
      emptyHint?: string;
      /**
       * Where the records other plugins hold are drawn ON this record. Maps a part term a provider
       * declared (`payment`, `delivery`) to the `admin.section` of this collection it belongs in, with
       * the words to show there while no such record exists. A part with no entry here, or whose
       * section is not on screen, stays in the linked-records list. `menu` opens the part's records from
       * the card's ⋯ instead of drawing them as rows, for a section whose own row already says what they
       * are (an order's payment row, and the payment record behind it). `emptyUnless` names fields of
       * this record that, once filled, already say what the part's records would (a tracking number on
       * a shipped order): the `empty` words are then not shown, since they would contradict the record.
       * A condition there asks for certain values of a field instead of any.
       */
      parts?: Record<string, { section: string; empty?: string; emptyUnless?: Array<string | ICollectionRecordStepCondition>; menu?: boolean }>;
    };
    /** The operator cannot change rows here. See `disableCreate`. */
    disableEdit?: boolean;
    defaultColumns?: string[];
    /** How records read in the admin list and which fields can be changed from it. */
    list?: ICollectionListView;
    /** What a record page's header says besides the title. */
    record?: ICollectionRecordView;
    group?: string;
    icon?: string;
    hidden?: boolean | ((args: { user: any }) => boolean);
    priority?: number;
    tabs?: {
      name: string;
      label: string;
      icon?: string;
    }[];
    sections?: {
      name: string;
      label: string;
      description?: string;
    }[];
    previewPrefixSettingsKey?: string;
  };
}
