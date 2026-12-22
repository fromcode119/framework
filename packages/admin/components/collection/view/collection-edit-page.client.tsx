import { use } from 'react';
import { ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ContextHooks } from '@fromcode119/react';
import { Bridge, prop } from '@fromcode119/react-class-components';

import { ThemeHooks } from '@/components/view/use-theme.client';
import { AuthHooks } from '@/components/view/use-auth.client';
import { AdminRuntimeContext } from '@/components/view/admin-runtime-context.client';
import { AdminAppearanceConstants } from '@/lib/appearance/constants/admin-appearance.constants';
import { CollectionEditPageView } from '@/components/collection/edit/view/collection-edit-page-view.client';
import { ICollectionEditPageValues } from '@/components/collection/interfaces/collection-edit-page-values.interface';

/**
 * Hook→class bridge: the ONLY place the irreducible Next.js App Router hooks (useRouter/
 * useSearchParams) and framework ContextHooks are read for the edit page. Their values are forwarded
 * as props to the `CollectionEditPageView` class, which owns all state, effects, and handlers.
 */
export class CollectionEditPage extends Bridge<ICollectionEditPageValues> {
  @prop declare params: Promise<{ pluginSlug: string; slug: string; id: string }>;

  protected read(): ICollectionEditPageValues {
    // In the record panel the page has an address and a router of its own, given to it by the runtime.
    const runtime = use(AdminRuntimeContext.context);
    const router = useRouter();
    const query = useSearchParams()?.toString() || '';
    return {
      route: use(this.params),
      router: runtime?.panel ? runtime.router : router,
      searchParams: new URLSearchParams(runtime?.panel ? runtime.panel.search : query),
      panel: runtime?.panel,
      collections: ContextHooks.useCollections(),
      settings: ContextHooks.useGlobalSettings(),
      theme: ThemeHooks.useTheme().theme,
      user: AuthHooks.useAuth().user,
      appearanceId: runtime?.activeAppearanceId ?? AdminAppearanceConstants.DEFAULT_APPEARANCE_ID,
    };
  }

  protected present(values: ICollectionEditPageValues): ReactNode {
    const { route, router, searchParams, collections, settings, theme, user, appearanceId, panel } = values;
    return (
      <CollectionEditPageView
        pluginSlug={route.pluginSlug}
        slug={route.slug}
        id={route.id}
        router={router}
        searchParams={searchParams}
        collections={collections}
        settings={settings}
        theme={theme}
        user={user}
        appearanceId={appearanceId}
        panel={panel}
      />
    );
  }
}
