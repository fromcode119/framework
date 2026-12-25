import { IDocumentPlan } from '@fromcode119/document-plan';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { DocumentContactProtection } from '@/lib/contact/document-contact-protection';
import { DocumentView } from '@/lib/document/document-view';
import { DocumentViewProps } from '@/lib/document/document-view-props';
import { FrontendCopyLocales } from '@/lib/i18n/frontend-copy-locales';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { IThemeSsrMarkupParts } from '@/lib/ssr/interfaces/theme-ssr-markup-parts.interface';

/**
 * The document around a server-rendered theme, as the native renderer runs it: a plan (`IDocumentPlan`) and the
 * theme's markup parts in, the page's HTML out. Like `ProgramWorld`, this file is translated, not run by Node, and
 * it reads nothing: everything it needs is in the plan.
 */
export class ProgramDocument {
  /** `translations`: the site's dictionary, when the plan leaves it to the renderer that already holds it. */
  static render(request: { plan: IDocumentPlan; markup: IThemeSsrMarkupParts | null; translations?: Record<string, unknown> }): string {
    const plan = request.translations ? { ...request.plan, translations: request.translations } : request.plan;
    // Every language of the storefront copy: the browser runtime carries English only.
    FrontendCopyLocales.register();
    const markup = request.markup ? ThemeSsrMarkup.fromParts(request.markup) : null;
    const html = ProgramDocument.hoistedInsideHead(renderToString(createElement(DocumentView.render as never, DocumentViewProps.of(plan, markup) as never)));
    return `<!DOCTYPE html>${plan.protectContacts ? DocumentContactProtection.protect(html) : html}`;
  }

  /**
   * The native renderer's `renderToString` writes the tags React hoists into `<head>` (title, meta, link) ahead of
   * the `<html>` root, where React DOM writes them inside `<head>`. Moving the root's opening tags in front of them
   * gives the bytes React DOM gives; tests compare the result with `renderToStaticMarkup` on the same plan.
   */
  private static hoistedInsideHead(html: string): string {
    const root = html.indexOf('<html');
    if (root <= 0) return html;
    const headOpen = html.indexOf('<head>', root);
    if (headOpen < 0) return html;
    const after = headOpen + '<head>'.length;
    return html.slice(root, after) + html.slice(0, root) + html.slice(after);
  }
}
