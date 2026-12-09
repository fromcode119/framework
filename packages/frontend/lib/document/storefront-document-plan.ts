import { DocumentContactProtection } from '@/lib/contact/document-contact-protection';
import { DocumentViewProps } from '@/lib/document/document-view-props';
import { DocumentMarkupRenderer } from '@/lib/document/document-markup-renderer';
import { DocumentView } from '@/lib/document/document-view';
import { DocumentRenderTiming, IDocumentPlan } from '@fromcode119/document-plan';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';

/**
 * The second half of a document: `assemble` turns a plan (`DocumentPlanGatherer.gather`, plain data) and
 * the server-rendered theme into the final bytes. The halves share nothing but the plan, so they can run
 * in different processes.
 */
export class StorefrontDocumentPlan {
  /** The document's HTML, uncompressed, for a plan and the server-rendered theme. */
  static assemble(plan: IDocumentPlan, markup: ThemeSsrMarkup | null, timing: DocumentRenderTiming): string {
    const html = timing.measureSync('markup', () => DocumentMarkupRenderer.render(DocumentView.render, DocumentViewProps.of(plan, markup)));
    return `<!DOCTYPE html>${plan.protectContacts ? DocumentContactProtection.protect(html) : html}`;
  }
}
