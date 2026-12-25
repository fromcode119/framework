import { RequestScope } from '../request-scope';

/** Whether this request is a confirmed account page: which section it opens, and whose it is. */
export class AccountPageState {
  private static readonly page = RequestScope.memo((): { section: string; person: unknown } => ({ section: '', person: undefined }));

  /** The account's guard confirmed the session behind this request. */
  static confirm(section: string, person: unknown): void {
    const page = AccountPageState.page();
    page.section = section;
    page.person = person;
  }

  /** The confirmed account page of this request; an empty `section` on every other. */
  static current(): { readonly section: string; readonly person: unknown } {
    return AccountPageState.page();
  }

  static isOpen(): boolean {
    return Boolean(AccountPageState.page().section);
  }
}
