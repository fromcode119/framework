import { IJsonFieldReference } from '@core/interfaces/json-field-reference.interface';
import { ConditionOperator } from '@core/enums/condition-operator.enum';
import { CodeLanguage } from '@core/enums/code-language.enum';
import { FieldWidth } from '@core/enums/field-width.enum';
import { FieldLevel } from '@core/enums/field-level.enum';
import { FieldPosition } from '@core/enums/field-position.enum';
import { FieldType } from '@core/enums/field-type.enum';

export interface IField {
  name: string;
  /**
   * Field kind. Collections declare this as a raw literal (`type: 'text'`) in their static field data;
   * the framework normalizes with `FieldType.resolve()`. Compare via `resolve()`, never with `===`
   * against an Enum member, or the check silently never matches.
   */
  type: FieldType | string;
  label?: string;
  placeholder?: string;
  /**
   * The plugin that added this field to another plugin's collection (`context.collections.extend`), set
   * by the framework. Its label and description are that plugin's to translate (`admin.extendedFields`),
   * since the owner of the collection has no words for a field it never declared. `'system'` marks a
   * field the framework adds itself (archive fields), whose words are the console's.
   */
  extendedBy?: string;
  localized?: boolean;
  required?: boolean;
  unique?: boolean;
  defaultValue?: any;
  /**
   * For select type. `tone` = list badge colour. `reachableFrom`, on a record's `status` options: the
   * stored statuses this option may be chosen from. Absent = from any. The record's header offers only
   * the options reachable from what the record holds now, so it never offers a move the server refuses.
   * `confirm`, on the same options: what choosing it sets off (an email, stock given back), said in the
   * question the header asks before it saves the new status. Absent = the question names only the status.
   */
  options?: { label: string; value: any; tone?: string; reachableFrom?: string[]; confirm?: string }[];
  relationTo?: string | string[]; // For relationship/upload type
  /**
   * A relationship to whichever collection REGISTERED itself as this entity's provider, instead of a
   * hardcoded `relationTo: '<other-plugin>-<collection>'`. The framework substitutes the provider's
   * slug into `relationTo`, so the searchable control, the list display and every join are unchanged.
   *
   * On a `text` or `json` field with the tag control it offers the same records and stores the value of
   * `admin.sourceField` (a short name) instead of the record's id.
   */
  relationToEntity?: string;
  hasMany?: boolean; // For relationship
  /**
   * Readable only by someone who reads the whole collection — an administrator, or a role granted
   * reading it. The framework's generic reads (lists, single records, page resolution) never return it
   * to anyone else, and refuse to filter, sort or search by it, so it cannot be guessed a prefix at a
   * time. For a value the public side of a collection must never carry: a stored access password, a
   * cost price, the address of a paid file. The owning plugin still reads it through its own routes.
   */
  staffOnly?: boolean;
  /**
   * Held back from a reader who does not read the whole collection while ANY of these sibling fields
   * holds a value on the record: content behind a password or a plan. The generic reads return it as
   * `null` and list it in the record's `withheldFields`, so a storefront can say why rather than show
   * an empty page; the owning plugin serves it to the reader entitled to it. Page resolution leaves it
   * to the plugin's content-resolution gate, which knows the visitor.
   */
  withheldWhen?: string[];
  /**
   * Derived data kept for one consumer — a prepared document a read route answers with, its sort and
   * filter keys. Not part of a read that does not name it: the public side of the generic reads and a
   * plugin's own `find` / `findOne` without `columns` leave it out, so every other read of the record
   * does not carry it. Staff reading the whole collection still see it in the console.
   */
  readOnRequest?: boolean;
  /**
   * `false`: the value is an address that is not a page on the site (an API path a phone reads, a route a
   * request goes to). A field named `slug`, `customPermalink`, `path` or `permalink` is taken as a page's
   * address and refused when it starts with a reserved root such as `/api` or `/plugins`; this field is
   * left out of that check.
   */
  permalink?: boolean;
  min?: number; // For number
  max?: number; // For number
  minLength?: number; // For text
  maxLength?: number; // For text
  language?: CodeLanguage | string; // For code; declared as a literal, compare with `CodeLanguage.resolve()`
  showTime?: boolean; // For date/datetime
  fields?: IField[]; // For array/group fields
  inputAliases?: string[];

  /**
   * Where ids live inside THIS field's JSON document — see {@link IJsonFieldReference}.
   *
   * Only for a `json` field. A `relationship` field already declares its target, and an
   * `array`/`group` field's sub-fields declare theirs; this is for the documents that declare
   * nothing and would otherwise carry a source deployment's ids across an import unchanged.
   */
  jsonReferences?: IJsonFieldReference[];
  admin?: {
    hidden?: boolean;
    readOnly?: boolean;
    description?: string;
    /**
     * Values only the running platform knows, named `{{name}}` in this field's TRANSLATED description
     * (an address to paste elsewhere). `description` itself already carries them.
     */
    descriptionValues?: Record<string, string>;
    /** Declared as a literal by collections; compare with `FieldPosition.resolve()`, never `===`. */
    position?: FieldPosition | string;
    component?: string;
    /**
     * How a saved record's card READS a field whose `component` edits it: this component draws the value
     * on the card (an order's lines as rows), and `component` appears only when the section is edited.
     * Without it a component field is its own interface and is drawn, working, on the card itself.
     */
    readComponent?: string;
    /** Optional reading order for a structured data table. Nested groups expand to their own columns. */
    tableLayout?: readonly {
      readonly key: string;
      readonly media?: boolean;
      /**
       * Read this column's value as a TAG, not as text — the reference prints an option's value
       * ("S", "Тъмносин меланж") as the same badge the record's own rows use for it.
       */
      readonly badge?: boolean;
      /** Use the values of a nested group as the display text, falling back to the named key. */
      readonly join?: { readonly from: string; readonly separator: string };
      /**
       * What an EMPTY cell of this column means, when empty is a value the runtime uses and not a gap.
       * Without it an empty cell reads "Not recorded" — which, for a variant that keeps no stock of its
       * own and so sells from its product's, says the opposite of what the storefront does. Translated
       * from `fields.<field>.tableEmpty.<key>` in the plugin's dictionary.
       */
      readonly empty?: string;
      /** The registered component that draws this column, as `admin.cell` does in a list: the cell is its `value`, the RECORD its `row`. */
      readonly cell?: string;
    }[];
    /**
     * Where a row of a structured data table LEADS, as a path with `{key}` standing for that row's
     * value of `key` — for example `/<plugin>/<list>?search={sku}`.
     *
     * A row of a table is a thing in its own right, and the console used to offer only "edit this
     * field", which opened the whole field in a drawer: clicking a variant to change its stock
     * showed every variant and every other value with it. When a field declares this, the row goes
     * to where that thing actually lives, and the drawer stays for editing the field as a whole.
     *
     * The framework never knows which path that is — only that the schema named one.
     */
    tableRowHref?: string;
    /**
     * What identifies ONE row of a structured data table, as a template over its columns — the same
     * `{key}` substitution `tableRowHref` uses, for example `{key}`.
     *
     * Needed by `tableRowComponent`: the console reads a row's cells, it does not know which entry of
     * the stored value produced them.
     */
    tableRowKey?: string;
    /**
     * The component that edits ONE row of a structured data table, opened from that row's menu.
     *
     * Without it the row's menu can only offer "edit this field", which opens the whole field in a
     * drawer: asking to change one variant showed every variant, and the one that was wanted had to
     * be found again inside. The component is given the row's `tableRowKey` value as `admin.rowKey`.
     */
    tableRowComponent?: string;
    /**
     * The component that makes ONE MORE of what a structured data table lists, drawn in the card's
     * own tool row beside the table's search. The console cannot know what creating one means — only
     * that the field offers it.
     */
    tableCreate?: string;
    /** Read a `component` field on the card as a plain value row; the component edits it with the section. */
    readAsValue?: boolean;
    /**
     * On a saved record's card, this field is read by the named sibling's `readComponent` (an order's
     * contact lines read inside its address) instead of as a row of its own. Its own control still edits
     * it in the section's sheet; unlike `renderedBy`, nothing about editing changes.
     */
    readBy?: string;
    /**
     * For a media field: the file types its picker lists and its upload control offers, in the
     * browser's `accept` syntax (`image/*`, `video/*`, `application/pdf`, comma separated). The picker
     * states the filter it applies; no declaration lists every file in the library.
     */
    accept?: string;
    /**
     * A registered field component that DISPLAYS this field's value in a collection list — the table
     * cell and the phone card — where `component` is the control that edits it. For a value only its
     * plugin can present: a price in its currency, a duration in its unit. Rendered with
     * `{ value, row, field }`; until the plugin's UI has loaded, the plain value shows.
     */
    cell?: string;
    /** A `select` that holds several of its options (stored as an array) — rendered as a multi-select. */
    multiple?: boolean;
    sourceCollection?: string;
    sourceField?: string;
    /**
     * For `relationship` fields: when a record is picked, copy values from the selected
     * related record into sibling fields on this form (live, before save).
     * Keys are the LOCAL sibling field names to fill; values are the source field on the
     * related record — a single field name, or a list of fields joined with a space
     * (e.g. `{ email: 'email', name: ['firstName', 'lastName'] }`).
     */
    autofill?: Record<string, string | readonly string[]>;
    handlesLocalization?: boolean;
    /** On a relationship: list these records on the record it points at. */
    backlink?: boolean;
    /** On an email: list these records on the person, and on the records that are them. */
    personEmail?: boolean;
    /** Declared as a literal by collections; compare with `FieldWidth.resolve()`, never `===`. */
    width?: FieldWidth | string;
    /**
     * The SIBLING field whose component renders this field's control.
     *
     * The admin's standard renderer skips a field that declares it, so several fields an operator
     * reads as one thing — an order's amounts, a date range — can be edited by a single component
     * through the reactive `record`/`onPatch` props.
     *
     * It is NOT `hidden`, and must not be used as a quiet substitute for it. Hidden asserts there is
     * no control, which Rule Zero forbids; this NAMES the control's owner, so "what edits this value?"
     * still has a written answer. The named field must be on the same form and declare
     * `admin.component`.
     */
    renderedBy?: string;
    /**
     * How often an operator needs this field: `everyday` (the default), `occasional` or `technical`.
     * The edit form opens on the everyday fields and says how many more there are; see `FieldLevel`.
     * Declared as a literal by collections; compare with `FieldLevel.resolve()`, never `===`.
     */
    level?: FieldLevel | string;
    /**
     * The section this field sits in starts COLLAPSED on the edit form: its card shows the title, how
     * many fields it holds and a Show button, and one click opens it. For values an operator rarely
     * reads but must be able to see — what the runtime computed from the record. Not `hidden`: the
     * section and its fields are always one click away, and a section holding a field with an error
     * opens by itself. Any field of the section declaring it collapses the section.
     */
    sectionCollapsed?: boolean;
    /**
     * Suppress the field's own label row.
     *
     * For a control that prints its own heading — a summary that already names each line it holds —
     * where the renderer's label would be the same word twice, stacked. Read by the field header and
     * declared here because an option that only exists at its read site is one nobody can find.
     */
    hideLabel?: boolean;
    /**
     * A `json` field the list search reads too, as text: rows whose identifiers live inside it (variant
     * SKUs and barcodes) are found by them. Text, number and select fields are always searched.
     */
    searchable?: boolean;
    /**
     * For a `CountryField` that overrides the platform country (Settings → Localization): when the
     * value is blank the control names the country actually in effect and where it came from, so an
     * empty box never hides the value a module runs on.
     */
    inheritsPlatformCountry?: boolean;
    condition?: {
      field: string;
      /** Declared as a literal by collections (`'equals'`); compare with `ConditionOperator.resolve()`, never `===`. */
      operator: ConditionOperator | string;
      value?: any;
    };
    tab?: string;
    section?: string;
    /** `section` as declared, before translation; set by the schema localizer. Names the section's slots. */
    sectionKey?: string;
    /**
     * The section this field sits in is drawn across the whole form instead of sharing the two columns
     * (`full`): for a value whose control needs the width — a list of rows, a block document.
     */
    sectionLayout?: string;
    /**
     * This field's `component` IS how the value reads on a saved record, not a control behind Edit.
     *
     * The console decides for itself whether a field is read as a value or drawn by its own component,
     * and it is right for nearly every field; a plugin whose component already presents the value — a
     * block editor, a list of rows — says so here. Without it such a field is read as data, which for
     * a `json` array means the card prints the array's indices.
     */
    inPlace?: boolean;
    /**
     * How a list of rows is laid out: `table` names the columns once in a header and gives each row one
     * line; left out, the rows stack as cards, which is what a reorderable list wants.
     */
    layout?: string;
    /**
     * The shape a text value must have for the runtime to use it, as a regular expression, with
     * `patternNote` the words shown under the box when it does not. It never blocks typing or saving —
     * it states what will happen, which is the whole reason a field can say this instead of a plugin
     * drawing its own control to print one warning.
     */
    pattern?: string;
    patternNote?: string;
    /**
     * What a stored 0 MEANS, for a number whose 0 is a setting rather than an amount — `'No limit'` on a
     * usage limit. The list and the record read it instead of a bare "0", which reads as "none allowed".
     */
    zeroLabel?: string;
    /** `LimitField`: what its number counts (`'days'`), translated like a label, and what "No limit" is stored as (empty when left out). */
    unit?: string; noLimitValue?: number | null;
  };
}
