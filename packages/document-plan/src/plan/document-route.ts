import { IDocumentPlanRequest } from '../interfaces/document-plan-request.interface';
import { IDocumentRenderRequest } from '../interfaces/document-render-request.interface';
import { IDocumentTarget } from '../interfaces/document-target.interface';

/**
 * Where an address leads, as data: the holding page of a site that is not published, or a document. A
 * redirect or a miss is not a route: the routing throws `DocumentRedirect` / `DocumentNotFound` for those,
 * and the host answers them its own way.
 */
export class DocumentRoute {
  private constructor(readonly target: IDocumentTarget | null) {}

  static holding(): DocumentRoute {
    return new DocumentRoute(null);
  }

  static document(target: IDocumentTarget): DocumentRoute {
    return new DocumentRoute(target);
  }

  get isHolding(): boolean {
    return this.target === null;
  }

  /** The document's target; asking for it on the holding route is a programming error. */
  get document(): IDocumentTarget {
    if (!this.target) throw new Error('The holding route has no document.');
    return this.target;
  }

  /** What the plan is gathered from. */
  planRequest(): IDocumentPlanRequest {
    const target = this.document;
    return { ...target, pageKind: target.pageKind.value };
  }

  /** What the theme render is given. */
  renderRequest(): IDocumentRenderRequest {
    const target = this.document;
    return {
      content: target.content, locale: target.locale, contentClassName: target.pageKind.contentClassName, contentStyle: target.pageKind.contentStyle,
      notFoundPath: target.notFoundPath, requestPath: target.requestPath, requestOrigin: target.requestOrigin, requestSearch: target.requestSearch,
      resolutionPlugin: target.resolutionPlugin, resolutionType: target.resolutionType,
    };
  }
}
