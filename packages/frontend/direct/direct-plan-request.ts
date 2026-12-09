/**
 * Whether a request asks for the document's PLAN as data (`x-fc-document-plan: 1`) and may have it. A plan carries
 * server-internal data (the render request, the generation, what was prefetched for the visitor's cookie), so only the
 * internal listener answers one; anywhere else the header means nothing and the request gets the page.
 */
export class DirectPlanRequest {
  static HEADER = 'x-fc-document-plan';

  static answered(headers: Headers, listenerAnswersPlans: boolean): boolean {
    return DirectPlanRequest.kind(headers, listenerAnswersPlans) === 'plan';
  }

  /**
   * What is asked: `plan` (header `1`) the whole plan, or `key` the rendered-document cache key and the site's
   * security headers only, which is all a cache hit needs. Null when nothing is asked or this listener answers none.
   */
  static kind(headers: Headers, listenerAnswersPlans: boolean): 'plan' | 'key' | null {
    if (!listenerAnswersPlans) return null;
    const value = headers.get(DirectPlanRequest.HEADER);
    return value === '1' ? 'plan' : value === 'key' ? 'key' : null;
  }
}
