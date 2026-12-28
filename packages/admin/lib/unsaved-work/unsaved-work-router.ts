import { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { UnsavedWork } from '@/lib/unsaved-work/unsaved-work';

/** Next's app router, asking first when the page it leaves holds something unsaved. `back()` is heard as the browser's own. */
export class UnsavedWorkRouter {
  static wrap(router: AppRouterInstance): AppRouterInstance {
    const guarded = (href: string, go: () => void) => { if (UnsavedWork.isAnotherPage(href)) UnsavedWork.shared.leave(go); else go(); };
    return {
      ...router,
      push: (href, options) => guarded(href, () => router.push(href, options)),
      replace: (href, options) => guarded(href, () => router.replace(href, options)),
    };
  }
}
