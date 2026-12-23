import { ConsoleEntryStep } from '@/lib/tenants/enums/console-entry-step.enum';

/**
 * What a console page does about its site before anything else, from the api's scope answer
 * (`/auth/tenants/available`). The console always stands in a site:
 *
 *  - tenancy off: nothing to do. A platform address means nothing there, so it goes to the plain one.
 *  - no site bound yet: it enters the one the api suggests (the address's own, the last one worked in, the
 *    first). A session that stepped out of its site for the platform gets the platform's pages over it.
 *  - opened fresh at a site's own address while the session stands in another: it enters the address's site.
 *  - the platform's pages are for who runs the platform, on a console not bound to one site.
 *  - no site to enter: whoever runs the platform adds the first one; anyone else is told there is none.
 */
export class ConsoleEntryRule {
  static next(response: any, page: { onPlatform: boolean; canManagePlatform: boolean; fresh: boolean }): { step: ConsoleEntryStep; siteId: string } {
    const answer = (step: ConsoleEntryStep, siteId = '') => ({ step, siteId });
    if (response?.multiTenant !== true) return answer(page.onPlatform ? ConsoleEntryStep.OPEN_SITE : ConsoleEntryStep.STAY);
    if (page.onPlatform && (!page.canManagePlatform || response.locked === true)) return answer(ConsoleEntryStep.OPEN_SITE);

    const site = String(response.site ?? '');
    const address = String(response.addressSite ?? '');
    if (site) {
      const elsewhere = page.fresh && !page.onPlatform && response.locked !== true && address !== '' && address !== site;
      return elsewhere ? answer(ConsoleEntryStep.ENTER, address) : answer(ConsoleEntryStep.STAY);
    }
    if (response.locked === true) return answer(ConsoleEntryStep.STAY);
    const suggested = String(response.suggested ?? '');
    if (suggested) return answer(response.left && page.canManagePlatform ? ConsoleEntryStep.ENTER_AND_OPEN_PLATFORM : ConsoleEntryStep.ENTER, suggested);
    if (!page.canManagePlatform) return answer(ConsoleEntryStep.NO_SITE);
    return answer(page.onPlatform ? ConsoleEntryStep.STAY : ConsoleEntryStep.ADD_SITE);
  }
}
