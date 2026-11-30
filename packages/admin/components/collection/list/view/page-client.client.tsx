import { use } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ContextHooks } from '@fromcode119/react';
import { Bridge, prop } from '@fromcode119/react-class-components';

import { ThemeHooks } from '@/components/view/use-theme.client';
import { AuthHooks } from '@/components/view/use-auth.client';
import { CollectionListPageView } from '@/components/collection/list/view/collection-list-page-view.client';
import { CollectionListControllerBuilder } from '@/components/collection/list/view/collection-list-controller-builder.client';
import { AdminRuntimeContext } from '@/components/view/admin-runtime-context.client';
import { AdminAppearanceConstants } from '@/lib/appearance/constants/admin-appearance.constants';
import { AdminPageRegistry } from '@/lib/appearance/admin-page-registry';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import type { ICollectionListPageValues } from '@/components/collection/list/interfaces/collection-list-page-values.interface';

/**
 * Hook→class bridge: the ONLY place the irreducible Next.js App Router hooks
 * (useRouter/usePathname/useSearchParams) and framework ContextHooks are read. Their values are
 * forwarded as props to the `CollectionListPageView` class, which owns all state and lifecycle.
 */
export class CollectionListPageClient extends Bridge<ICollectionListPageValues> {
  @prop declare params: PromiseLike<{ pluginSlug: string; slug: string }>;

  protected read(): ICollectionListPageValues {
    return {
      route: use(this.params),
      router: useRouter(),
      pathname: usePathname(),
      searchParams: new URLSearchParams(useSearchParams()?.toString() || ''),
      collections: ContextHooks.useCollections(),
      settings: ContextHooks.useGlobalSettings(),
      theme: ThemeHooks.useTheme().theme,
      user: AuthHooks.useAuth().user,
      appearanceId: use(AdminRuntimeContext.context)?.activeAppearanceId ?? AdminAppearanceConstants.DEFAULT_APPEARANCE_ID,
    };
  }

  protected present(values: ICollectionListPageValues): ReactNode {
    const { route, router, pathname, searchParams, collections, settings, theme, user, appearanceId } = values;
    const standard = (
      <CollectionListPageView
        pluginSlug={route.pluginSlug}
        slug={route.slug}
        router={router}
        pathname={pathname}
        searchParams={searchParams}
        collections={collections}
        settings={settings}
        theme={theme}
        user={user}
      />
    );
    // An appearance that draws its own list screens gets this one too, with the standard list to fall back on.
    const AppearanceList = AdminPageRegistry.shared.resolve(appearanceId, AdminPageKeys.COLLECTION_LIST);
    const collection = AppearanceList ? AdminCollectionUtils.resolveCollection(collections, route.pluginSlug, route.slug) : null;
    if (!AppearanceList || !collection) return standard;
    const list = CollectionListControllerBuilder.build({ pluginSlug: route.pluginSlug, slug: route.slug, collection, user, standard });
    return <AppearanceList key={`${route.pluginSlug}/${route.slug}`} list={list} />;
  }
}
