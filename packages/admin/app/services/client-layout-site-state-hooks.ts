import React from 'react';

import { AdminApi } from '@/lib/api';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminSiteBinding } from '@/lib/admin-site-binding';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { ConsoleEntryRule } from '@/lib/tenants/console-entry-rule';
import { ConsoleSiteEntry } from '@/lib/tenants/console-site-entry';
import { ConsoleSiteState } from '@/lib/tenants/console-site-state';
import { ConsoleEntryStep } from '@/lib/tenants/enums/console-entry-step.enum';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { IUser } from '@/components/interfaces/user.interface';

/**
 * The site this console page stands in, and getting into one when it stands in none.
 *
 * An account's admin role can live on a MEMBERSHIP, which only applies while that site is in scope, and a
 * site's own menu needs its site too. So the console never waits to be told which site: it enters the one
 * `ConsoleEntryRule` names. The switcher at the head of the menu is where a person changes it.
 */
export class ClientLayoutSiteStateHooks {
  static useState(user: IUser | null | undefined, isAuthPage: boolean) {
    /** `null` until the api answers, and when it cannot: the menu then names no site rather than a guess. */
    const [state, setState] = React.useState<ConsoleSiteState | null>(null);
    const [noSite, setNoSite] = React.useState(false);
    const [moving, setMoving] = React.useState(false);
    const canManagePlatform = PlatformAccess.canManagePlatform(user);
    const signedIn = Boolean(user) && !isAuthPage;

    React.useEffect(() => {
      if (!signedIn) return;
      let live = true;
      // `noDedupe`: which site this is must never come from a remembered answer; it changes with every switch.
      AdminApi.get(AdminConstants.ENDPOINTS.AUTH.TENANTS_AVAILABLE, { noDedupe: true })
        .then(async (response: any) => {
          if (!live) return;
          AdminSiteBinding.record(response?.current ?? null);
          const next = ConsoleEntryRule.next(response, { onPlatform: AdminPathUtils.isPlatformPage(), canManagePlatform, fresh: ConsoleSiteEntry.isFresh() });
          const leaves = next.step !== ConsoleEntryStep.STAY && next.step !== ConsoleEntryStep.NO_SITE;
          if (leaves) setMoving(true);
          if (await ConsoleSiteEntry.take(next)) return;
          if (!live) return;
          if (response?.site) ConsoleSiteEntry.settle();
          setMoving(false);
          setNoSite(next.step === ConsoleEntryStep.NO_SITE);
          setState(ConsoleSiteState.from(response));
        })
        .catch(() => undefined);
      return () => { live = false; };
    }, [signedIn, canManagePlatform]);

    return {
      state,
      /** This account reaches no site: it is told so, not handed an admin where every screen fails. */
      noSite: signedIn && noSite,
      /** The page is about to be replaced by the same console in its site. */
      moving: signedIn && moving,
    };
  }
}
