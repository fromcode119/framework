/**
 * "Answer this request with a redirect." A value the document logic throws instead of calling a web
 * framework's own redirect, so the same logic runs under any host; the host turns it into its answer
 * (an HTTP 307/308 with `Location`). Nothing between the throw and the host may swallow it — a catch
 * that does turns the gate that threw it off.
 */
export class DocumentRedirect extends Error {
  constructor(readonly location: string, readonly permanent: boolean) {
    super(`document redirect to ${location}`);
    this.name = 'DocumentRedirect';
    Object.setPrototypeOf(this, DocumentRedirect.prototype);
  }
}
