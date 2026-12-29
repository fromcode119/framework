import { AccountSection } from '@react/account/account-section';
import { AccountSummaryStore } from '@react/account/account-summary-store';

/**
 * Which sections the menu lists for this person. A section declared `whenFilled` is listed once its contributor says
 * there is something in it, so nobody is led to a row of empty pages. Three rules keep that from hiding anything real:
 *
 * - its address always opens it, and the section that is open is listed;
 * - a contributor that failed says nothing about the list, so the section stays;
 * - while the answer is still on its way the entry waits, instead of appearing and then vanishing.
 */
export class AccountSectionVisibility {
  static listed(sections: AccountSection[], activeKey: string): AccountSection[] {
    return sections.filter((section) => section.key === activeKey || AccountSectionVisibility.isListed(section));
  }

  /** The empty sections a person can start themselves, for the overview to offer. */
  static invited(sections: AccountSection[]): AccountSection[] {
    return sections.filter((section) => Boolean(section.inviteLabelKey) && AccountSectionVisibility.isEmpty(section));
  }

  static isEmpty(section: AccountSection): boolean {
    return section.whenFilled && AccountSummaryStore.section(section.key)?.empty === true;
  }

  private static isListed(section: AccountSection): boolean {
    if (!section.whenFilled) return true;
    const summary = AccountSummaryStore.section(section.key);
    return summary ? summary.empty !== true : AccountSummaryStore.settled();
  }
}
