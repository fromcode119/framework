import { Platform } from '@fromcode119/react-class-components';

/**
 * A page of the console shown inside another of its pages.
 *
 * The frame says so by its name, which every page opened in it keeps. Being framed is not enough to tell:
 * a console can stand whole in somebody's frame.
 */
export class ConsoleFrameName {
  /** Only the page: no menu and no header around it. */
  static readonly PAGE_ONLY = 'fc-page-only';

  static isPageOnly(): boolean {
    return Platform.isBrowser && window.name === ConsoleFrameName.PAGE_ONLY;
  }
}
