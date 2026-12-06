import { prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';

/**
 * An admin page whose address carries parameters (`/users/[id]`, `/[pluginSlug]/[slug]`, …).
 *
 * Next hands the segments over as a Promise. Every such page used to await it on its own, copy each
 * segment into a separate `@state` field, keep a `mounted` flag so a late answer could not write into
 * an unmounted page, and raise a `resolved` flag at the end — the same fifteen lines in every page.
 * This does that once: the segments land in `route`, `resolved` says whether they have arrived, and
 * a page that must act on them (fetch the record, redirect) does it in {@link routeResolved}.
 *
 * `route` is empty until `resolved` is true, so a page reads it only after checking `resolved` —
 * which is exactly when every page read its copied fields before.
 */
export abstract class RouteParamsPage<TParams extends object, S = Record<string, unknown>>
  extends AdminComponent<{ params: Promise<TParams> }, S> {
  @prop declare params: Promise<TParams>;

  @state protected route = {} as TParams;
  @state protected resolved = false;

  protected mounted = false;

  async componentDidMount(): Promise<void> {
    this.mounted = true;
    this.beforeRoute();
    const route = await this.params;
    if (!this.mounted) return;
    this.route = route;
    this.resolved = true;
    this.routeResolved(route);
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  /** Runs on mount, before the parameters arrive — for work that does not need them. */
  protected beforeRoute(): void {}

  /** Runs once the parameters have arrived and the page is still mounted. */
  protected routeResolved(_route: TParams): void {}
}
