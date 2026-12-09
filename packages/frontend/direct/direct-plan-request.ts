/**
 * Whether a request asks for the document's PLAN as data (`x-fc-document-plan: 1`) and may have it. A plan carries
 * server-internal data (the render request, the generation, what was prefetched for the visitor's cookie), so only the
 * internal listener answers one; anywhere else the header means nothing and the request gets the page.
 */
export class DirectPlanRequest {
  static HEADER = 'x-fc-document-plan';

  static answered(headers: Headers, listenerAnswersPlans: boolean): boolean {
    return listenerAnswersPlans && headers.get(DirectPlanRequest.HEADER) === '1';
  }
}
