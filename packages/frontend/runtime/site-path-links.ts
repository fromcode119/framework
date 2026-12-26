import { SitePathUtils } from '@fromcode119/core/client';

/**
 * On a site shown under a path of another site, keeps that path in front of the addresses the page's own
 * scripts write after it loads. The document already carries them; a component drawing a link again writes
 * the site's plain `/prices`, which on this address is another site's page.
 */
export class SitePathLinks {
  private static readonly ATTRIBUTES = ['href', 'src', 'action'] as const;

  static install(): void {
    if (!SitePathUtils.current()) return;
    SitePathLinks.within(document.documentElement);
    new MutationObserver((changes) => changes.forEach(SitePathLinks.settle))
      .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: [...SitePathLinks.ATTRIBUTES] });
  }

  private static settle(change: MutationRecord): void {
    if (change.type === 'attributes') SitePathLinks.fix(change.target as Element);
    change.addedNodes.forEach((node) => { if (node instanceof Element) SitePathLinks.within(node); });
  }

  private static within(root: Element): void {
    SitePathLinks.fix(root);
    root.querySelectorAll('[href^="/"],[src^="/"],[action^="/"]').forEach(SitePathLinks.fix);
  }

  private static fix(element: Element): void {
    for (const name of SitePathLinks.ATTRIBUTES) {
      const value = element.getAttribute(name);
      const wanted = value ? SitePathUtils.href(value) : value;
      if (wanted && wanted !== value) element.setAttribute(name, wanted);
    }
  }
}
