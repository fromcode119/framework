import { OverlayLayer } from '@/components/ui/overlay-layer';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { ThemeMode } from '@fromcode119/core/client';
import { ReactNode } from 'react';
import { Reactor, prop, state, bound, ref, watch } from '@fromcode119/react-class-components';
import { Ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { UiFieldUtils } from '@/lib/ui';
import { SelectUtils } from '@/components/ui/select-utils';
import { SelectMenu } from '@/components/ui/view/select-menu.client';
import { IOption } from '@/components/ui/interfaces/option.interface';
import { ThemeContext } from '@/components/view/theme-context-store.client';
import { IThemeContextType } from '@/components/interfaces/theme-context-type.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Spinner } from '@/components/ui/view/spinner.client';

export class Select extends Reactor {
  /**
   * The live light/dark mode, so a caller that does not pass `theme` still gets a menu that matches
   * the page. It used to fall back to LIGHT, which is not a default so much as a wrong answer: the
   * first-run setup wizard's timezone menu rendered white-on-white over a dark console. An explicit
   * `theme` prop still wins, for the pages that already thread one through.
   */
  static contextType = ThemeContext.context;
  declare context: IThemeContextType | undefined;
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<Select, 'value' | 'onChange' | 'options' | 'placeholder' | 'disabled' | 'theme' | 'className' | 'triggerClassName' | 'label' | 'searchable' | 'size' | 'onSearchChange' | 'clearable' | 'isLoading' | 'onCreateOption' | 'createOptionLabel' | 'onDeleteOption' | 'menuNote' | 'searching'>;

  @prop declare value: string;
  @prop declare onChange: (value: string) => void;
  @prop declare options: IOption[];
  @prop declare placeholder?: string;
  @prop declare disabled?: boolean;
  @prop declare theme?: ThemeMode;
  @prop declare className?: string;
  @prop declare triggerClassName?: string;
  @prop declare label?: string;
  @prop declare searchable?: boolean;
  @prop declare size?: FieldSize;
  /**
   * The owner wants the typed text — and by supplying this it also OWNS the result set: it searched for
   * that text itself (usually on the server), so `options` IS the answer and is listed as it came.
   * Filtering it again by label was silent and lossy: a product the server found by its SKU, barcode or
   * variant carries none of that in its label, so the menu read "no results" over a correct answer.
   */
  @prop declare onSearchChange?: (value: string) => void;
  /** One line under the list — above all an honest cap: a menu that just stops at its limit tells
   *  the operator nothing, and a short list then reads as the whole catalogue. */
  @prop declare menuNote?: string;
  /** A search is in flight: the menu says so instead of "no results", so a list that is merely not
   *  loaded yet is never mistaken for a collection with nothing in it. */
  @prop declare searching?: boolean;
  @prop declare clearable?: boolean;
  /**
   * The options are still being fetched.
   *
   * Every select whose options come from a request needs this, and six plugin fields were already
   * passing `isLoading` to a component that did not declare it — React dropped the prop silently, so
   * each of those fields rendered as an ordinary EMPTY select while its request was in flight, which
   * reads as "there is nothing to choose" rather than "not yet". Rendered like `Button.isLoading`.
   */
  @prop declare isLoading?: boolean;
  /**
   * Makes the select creatable: when the typed text matches no option, the menu offers to create it and
   * hands the text here. The owner creates the option and updates `options`; this select does not hold a
   * list of its own, so what the user sees afterwards is whatever the owner supplies.
   *
   * Selecting the newly created value is the owner's job too — it knows the value the label maps to.
   */
  @prop declare onCreateOption?: (label: string) => void;
  /** Wording for the create row. Callers with their own i18n pass it; default is English like the rest of this menu. */
  @prop declare createOptionLabel?: (input: string) => string;
  /**
   * Lets the operator remove an option the owner marked `deletable`. The owner performs the actual
   * removal and updates `options`; the menu stays open-agnostic — deletion is not selection.
   */
  @prop declare onDeleteOption?: (value: string) => void;

  @ref declare triggerRef: Ref<HTMLDivElement>;
  @ref declare menuRef: Ref<HTMLDivElement>;
  @ref declare searchInputRef: Ref<HTMLInputElement>;

  @state isOpen = false;
  @state searchValue = '';
  @state coords: { top?: number; bottom?: number; left: number; width: number } = { left: 0, width: 0 };

  /** The options as the menu lists them: the owner's own answer, or this select's label filter. */
  private getFilteredOptions() {
    return this.onSearchChange ? this.options : SelectUtils.filter(this.options, this.searchValue);
  }

  @bound updatePosition(): void {
    if (this.triggerRef.current) {
      const rect = this.triggerRef.current.getBoundingClientRect();
      const margin = 8;
      const filteredCount = this.getFilteredOptions().length;
      // Estimate decides only WHICH SIDE the menu opens on. It must never place the flipped menu:
      // an overshot estimate left a gap above the trigger. A flipped menu anchors its BOTTOM to it.
      const estimatedHeight = Math.min(filteredCount * 40 + (this.offersSearch ? 58 : 8) + 8, 300);
      const opensUp = rect.bottom + margin + estimatedHeight > window.innerHeight && rect.top > window.innerHeight - rect.bottom;

      this.coords = opensUp
        ? { bottom: window.innerHeight - rect.top + margin, left: rect.left, width: rect.width }
        : { top: rect.bottom + margin, left: rect.left, width: rect.width };
    }
  }

  private get offersSearch(): boolean {
    return SelectUtils.offersSearch(this.searchable, Boolean(this.onSearchChange || this.onCreateOption), this.options?.length ?? 0);
  }

  @bound handleCreate(label: string): void {
    this.onCreateOption?.(label);
    this.isOpen = false;
  }

  private layer = new OverlayLayer();

  /** Escape, or Down into the list, with the focus still on the field, where a list without a search box leaves it. */
  @bound private onKeyDown(event: KeyboardEvent): void {
    if (!this.isOpen) return;
    if (this.layer.answers(event)) { this.handleEscape(); return; }
    if (event.key !== 'ArrowDown' || !this.triggerRef.current?.querySelector('button')?.matches(':focus')) return;
    event.preventDefault();
    const rows = this.menuRef.current;
    (rows?.querySelector<HTMLElement>('button.fc-menu-action[aria-current]') ?? rows?.querySelector<HTMLElement>('button.fc-menu-action'))?.focus();
  }

  // Escape closes the list and gives the focus back to the field, as any console menu does.
  @bound handleEscape(): void { this.clearSearch(); this.isOpen = false; this.triggerRef.current?.querySelector('button')?.focus(); }

  @bound handleClickOutside(event: MouseEvent): void {
    const target = event.target as Node;
    if (this.triggerRef.current && !this.triggerRef.current.contains(target) && this.menuRef.current && !this.menuRef.current.contains(target)) {
      this.isOpen = false;
    }
  }

  private addPositionListeners(): void {
    this.updatePosition();
    window.addEventListener('scroll', this.updatePosition, true);
    window.addEventListener('resize', this.updatePosition);
    if (this.offersSearch) {
      setTimeout(() => this.searchInputRef.current?.focus(), 50);
    }
  }

  /**
   * Empties the search box and tells the owner it is empty — every path that leaves the menu behind.
   *
   * Selecting an option must do this HERE rather than leave it to the `isOpen` watch: choosing can
   * change the owner's React key for this select (a row keyed by the id it just gained) and the
   * instance is unmounted before the watch runs, so an owner that searches on the server was never
   * told the box went empty, and reopening showed the LAST search's result under an empty box.
   */
  @bound clearSearch(): void {
    this.searchValue = '';
    this.onSearchChange?.('');
  }

  private removePositionListeners(): void {
    window.removeEventListener('scroll', this.updatePosition, true);
    window.removeEventListener('resize', this.updatePosition);
  }

  componentDidMount(): void {
    document.addEventListener('mousedown', this.handleClickOutside);
    document.addEventListener('keydown', this.onKeyDown);
    if (this.isOpen) this.addPositionListeners();
  }

  @watch('isOpen') onOpenChange(next: boolean): void {
    if (next) {
      this.addPositionListeners();
    } else {
      this.removePositionListeners();
      this.clearSearch();
    }
  }

  @watch('searchValue') onSearchValueChange(): void {
    // Filtered option count may have changed while open — reposition.
    if (this.isOpen) this.updatePosition();
  }

  componentWillUnmount(): void {
    document.removeEventListener('mousedown', this.handleClickOutside);
    document.removeEventListener('keydown', this.onKeyDown);
    this.removePositionListeners();
  }

  render(): ReactNode {
    const { value, onChange, options, label, onSearchChange } = this;
    const placeholder = this.placeholder ?? AdminI18n.t('ui.select.placeholder');
    const isLoading = this.isLoading ?? false;
    // Loading is a form of disabled: there is nothing to pick yet, so the trigger must not open.
    const disabled = (this.disabled ?? false) || isLoading;
    const theme = this.theme ?? this.context?.theme ?? ThemeMode.LIGHT;
    const className = this.className ?? '';
    const triggerClassName = this.triggerClassName ?? '';
    const searchable = this.offersSearch;
    const size = this.size ?? FieldSize.MD;
    const clearable = this.clearable ?? false;
    const { isOpen, searchValue, coords } = this;
    const setIsOpen = (next: boolean) => { this.isOpen = next; };
    const setSearchValue = (next: string) => { this.searchValue = next; };
    const isDarkTheme = theme === ThemeMode.DARK;
    const { trigger: triggerThemeClasses, emptyLabel: emptyLabelThemeClasses, chevron: chevronThemeClasses } = SelectUtils.triggerClasses(isDarkTheme);

    const selectedOption = SelectUtils.findSelected(options, value);
    const canClear = clearable && Boolean(selectedOption) && !disabled;

    const filteredOptions = this.getFilteredOptions();
    const groupedFilteredOptions = SelectUtils.group(filteredOptions);
    const showGroupHeaders = SelectUtils.showGroupHeaders(groupedFilteredOptions);

    return (
    <div className={`fc-field-stack w-full ${className}`}>
      {/* The label focuses the field like a native one; wrapping would forward option clicks to the trigger. */}
      {label && <label className={UiFieldUtils.TEXT.LABEL} onClick={() => this.triggerRef.current?.querySelector('button')?.focus()}>{label}</label>}
      <div className="relative w-full" ref={this.triggerRef} data-fc-layer={this.layer.mark(isOpen)}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setIsOpen(!isOpen)}
          className={`${UiFieldUtils.getFieldClasses(size, `flex items-center text-start group overflow-hidden relative ${triggerClassName}`)} ${triggerThemeClasses} ${isOpen ? 'fc-field--open' : ''} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <span className={`relative z-10 min-w-0 flex-1 truncate ${!selectedOption ? emptyLabelThemeClasses : ''}`}>
             <div className="flex flex-col leading-5">
                {selectedOption ? (
                  <span className="truncate">{selectedOption.label}</span>
                ) : (
                  <span className="truncate">{placeholder ?? ''}</span>
                )}
             </div>
          </span>

          {/* The chevron keeps its place at the right edge; the clear button sits to its LEFT. */}
          <span className="relative z-10 ms-2 flex flex-shrink-0 items-center">
            {isLoading ? (
              <Spinner small className="fc-spinner--muted" />
            ) : (
              <span className={chevronThemeClasses}>
                <FrameworkIcons.ChevronsUpDown size={14} />
              </span>
            )}
          </span>

        </button>

        {/*
          A SIBLING of the trigger, not a child of it: a `<button>` inside a `<button>` is invalid HTML.
          Overlaid on the trigger's reserved right padding.
        */}
        {canClear ? (
          <button
            type="button"
            aria-label={AdminI18n.t('ui.select.clear')}
            title={AdminI18n.t('ui.select.clear')}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onChange('');
              this.clearSearch();
              setIsOpen(false);
            }}
            className={`absolute top-1/2 end-8 z-20 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full fc-size-xs font-medium leading-none transition-colors fc-tone-muted fc-tone-hover fc-tone-hover-text`}
          >
            x
          </button>
        ) : null}

        {isOpen && (
          <SelectMenu
            theme={theme}
            searchable={searchable}
            searchValue={searchValue}
            coords={coords}
            filteredOptions={filteredOptions}
            menuNote={this.menuNote}
            searching={this.searching ?? false}
            groupedFilteredOptions={groupedFilteredOptions}
            showGroupHeaders={showGroupHeaders}
            selectedOption={selectedOption}
            menuRef={this.menuRef}
            searchInputRef={this.searchInputRef}
            onSearchChange={(next) => {
              setSearchValue(next);
              onSearchChange?.(next);
            }}
            onSelect={(finalVal) => {
              this.clearSearch();
              onChange(finalVal);
              setIsOpen(false);
            }}
            onCreate={this.onCreateOption ? this.handleCreate : undefined}
            onEscape={this.handleEscape}
            onDelete={this.onDeleteOption}
            createLabel={this.createOptionLabel?.(searchValue.trim())}
          />
        )}
      </div>
    </div>
    );
  }
}
