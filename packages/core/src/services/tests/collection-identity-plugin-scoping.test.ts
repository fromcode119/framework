import { describe, expect, it } from 'vitest';
import { CollectionIdentityService } from '@core/services/collection-identity-service';

/**
 * Two plugins may name a collection the same thing, and several do: `categories` belongs to both
 * a catalog plugin and a content plugin, `tags` to more than that. A reference that names its
 * plugin must land inside that plugin.
 *
 * It did not. The candidate set for `catalog-categories` includes the bare tail `categories` so
 * that legacy unprefixed references keep working, and the content plugin's `shortSlug` is exactly
 * `categories` — so the match came down to registry order. On a real catalogue the content plugin
 * won: every product's category id was looked up in the content plugin's table, 404'd, and rendered as
 * "Deleted item (13)" while category 13 sat in `fcp_catalog_categories` the whole time. Nothing
 * logged, and the field declaration was correct.
 *
 * The registry here is ordered content-first deliberately — that is the order that fails.
 */
describe('CollectionIdentityService plugin-scoped slug resolution', () => {
  const service = new CollectionIdentityService();

  const collections = [
    { slug: 'content-categories', shortSlug: 'categories', pluginSlug: 'content' },
    { slug: 'catalog-categories', shortSlug: 'categories', pluginSlug: 'catalog' },
    { slug: 'media', shortSlug: 'media', pluginSlug: '' },
  ];

  it('resolves a prefixed reference to its OWN plugin, not to the one registered first', () => {
    expect(service.resolveRegisteredSlug('catalog-categories', collections)).toBe('catalog-categories');
  });

  it('resolves the other side of the same collision correctly too', () => {
    expect(service.resolveRegisteredSlug('content-categories', collections)).toBe('content-categories');
  });

  it('honours the @plugin/collection spelling', () => {
    expect(service.resolveRegisteredSlug('@catalog/categories', collections)).toBe('catalog-categories');
  });

  it('honours the physical table spelling', () => {
    expect(service.resolveRegisteredSlug('catalog_categories', collections)).toBe('catalog-categories');
  });

  /** An explicit plugin argument is a filter, so it must never widen to another plugin's match. */
  it('keeps an explicit plugin filter narrow', () => {
    expect(service.resolveRegisteredSlug('categories', collections, 'catalog')).toBe('catalog-categories');
    expect(service.resolveRegisteredSlug('categories', collections, 'content')).toBe('content-categories');
  });

  /** The regression edge: a reference naming no plugin must resolve exactly as it always did. */
  it('still resolves an unprefixed reference', () => {
    expect(service.resolveRegisteredSlug('media', collections)).toBe('media');
  });

  /**
   * `product-tags` looks prefixed but `product` is not a plugin, so the restricted pass finds
   * nothing and the unrestricted pass has to answer — otherwise this fix would break every
   * hyphenated collection name that is not a plugin prefix.
   */
  it('falls back to the unrestricted pass when the implied plugin does not exist', () => {
    const withHyphenatedName = [{ slug: 'product-tags', shortSlug: 'product-tags', pluginSlug: 'catalog' }];
    expect(service.resolveRegisteredSlug('product-tags', withHyphenatedName)).toBe('product-tags');
  });

  /** Another extension's `staff` stood first in the registry and answered for `visit-staff`. */
  it("prefers the collection of that full name to another extension's shorter one", () => {
    const people = [
      { slug: 'fcp_shop_staff', unprefixedSlug: 'shop-staff', shortSlug: 'staff', pluginSlug: 'shop' },
      { slug: 'fcp_visits_visit_staff', unprefixedSlug: 'visit-staff', shortSlug: 'staff', pluginSlug: 'visits' },
    ];
    expect(service.resolveRegisteredSlug('visit-staff', people)).toBe('fcp_visits_visit_staff');
  });

  it("prefers a collection's full name to another extension's short name", () => {
    const plans = [
      { slug: 'fcp_alerts_alert_plans', unprefixedSlug: 'alert-plans', shortSlug: 'plans', pluginSlug: 'alerts' },
      { slug: 'fcp_club_plans', unprefixedSlug: 'plans', shortSlug: 'plans', pluginSlug: 'club' },
    ];
    expect(service.resolveRegisteredSlug('plans', plans)).toBe('fcp_club_plans');
  });

  it('returns the reference unchanged when nothing matches', () => {
    expect(service.resolveRegisteredSlug('catalog-widgets', collections)).toBe('catalog-widgets');
  });

  it('returns empty for an empty reference', () => {
    expect(service.resolveRegisteredSlug('', collections)).toBe('');
  });
});
