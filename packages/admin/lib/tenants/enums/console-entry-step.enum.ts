import { Enum } from '@fromcode119/react-class-components';

/** What a console page does about its site (`ConsoleEntryRule`). */
export class ConsoleEntryStep extends Enum {
  static readonly STAY = new ConsoleEntryStep('stay');
  /** Enter the named site and open this page again in it. */
  static readonly ENTER = new ConsoleEntryStep('enter');
  /** Enter the named site and open the platform's pages over it. */
  static readonly ENTER_AND_OPEN_PLATFORM = new ConsoleEntryStep('enter-and-open-platform');
  /** This is no address of the platform's for this person or console: open the site's own start page. */
  static readonly OPEN_SITE = new ConsoleEntryStep('open-site');
  /** There is no site yet and this person can add one. */
  static readonly ADD_SITE = new ConsoleEntryStep('add-site');
  /** There is no site this person may enter. */
  static readonly NO_SITE = new ConsoleEntryStep('no-site');

  private constructor(value: string) {
    super(value);
  }
}
