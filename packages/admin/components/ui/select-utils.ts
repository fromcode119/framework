import { IOption } from '@/components/ui/interfaces/option.interface';
import { ISelectOptionGroup } from '@/components/ui/interfaces/select-option-group.interface';

/**
 * Pure helpers for {@link Select}: option-value normalization, search filtering, and
 * grouping/sectioning. Extracted from the component so its class file stays under the
 * size limit; logic is unchanged.
 */
export class SelectUtils {
  /** Resolves an option/value to a stable string for comparison (handles object-shaped values). */
  /** A list longer than this opens with a search box (see `Select`). */
  static readonly SEARCH_FROM = 7;

  /**
   * Whether a list opens with a search box. Unless the caller says, only when there is something to search:
   * a long list, a list the owner searches itself, or one that takes a new option typed in. Draft/Published and
   * three payment methods each opened a search box above two or three rows.
   */
  static offersSearch(searchable: boolean | undefined, ownsSearch: boolean, optionCount: number): boolean {
    return searchable ?? (ownsSearch || optionCount > SelectUtils.SEARCH_FROM);
  }

  static normalizeValue(value: any): string {
    return value && typeof value === 'object'
      ? (value.value || value.id || value.slug)
      : String(value);
  }

  static findSelected(options: IOption[], value: string): IOption | undefined {
    const curVal = SelectUtils.normalizeValue(value);
    return options.find(opt => SelectUtils.normalizeValue(opt.value) === curVal);
  }

  static filter(options: IOption[], searchValue: string): IOption[] {
    return options.filter(opt =>
      opt.label.toLowerCase().includes(searchValue.toLowerCase())
    );
  }

  static group(filteredOptions: IOption[]): ISelectOptionGroup[] {
    return filteredOptions.reduce((acc, opt) => {
      const groupName = opt.group || 'Options';
      const existingGroup = acc.find((g) => g.name === groupName);
      if (existingGroup) {
        existingGroup.options.push(opt);
      } else {
        acc.push({ name: groupName, options: [opt] });
      }
      return acc;
    }, [] as ISelectOptionGroup[]);
  }

  static showGroupHeaders(groups: ISelectOptionGroup[]): boolean {
    return groups.length > 1 || (groups.length === 1 && groups[0].name !== 'Options');
  }

  static sections(groupOptions: IOption[]): ISelectOptionGroup[] {
    return groupOptions.reduce((acc, opt) => {
      const sectionName = opt.section || '';
      const existing = acc.find((s) => s.name === sectionName);
      if (existing) {
        existing.options.push(opt);
      } else {
        acc.push({ name: sectionName, options: [opt] });
      }
      return acc;
    }, [] as ISelectOptionGroup[]);
  }

  static showSectionHeaders(sections: ISelectOptionGroup[]): boolean {
    return sections.length > 1 || (sections.length === 1 && sections[0].name !== '');
  }

  /** The trigger's dark/light classes: the part of the trigger that depends only on the theme. */
  /**
   * The trigger is a field like any other: its ground, edge and ink come from `.fc-field`, in light and
   * in dark. It used to repaint itself for the dark theme with a navy fill and an indigo edge, so every
   * choice on a dark screen stood out from the inputs beside it.
   */
  static triggerClasses(_isDarkTheme: boolean): { trigger: string; emptyLabel: string; chevron: string } {
    return { trigger: '', emptyLabel: 'fc-field__empty', chevron: 'fc-field__chevron' };
  }

  /** Moves the focus from the field into its open list: to the chosen row, or the first one. */
  static enter(menu: HTMLElement | null, event: KeyboardEvent): void {
    event.preventDefault();
    (menu?.querySelector<HTMLElement>('button.fc-menu-action[aria-current]') ?? menu?.querySelector<HTMLElement>('button.fc-menu-action'))?.focus();
  }
}
