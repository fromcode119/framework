/**
 * "There is no document at this address." Thrown instead of a web framework's own not-found call, for
 * the same reason as {@link DocumentRedirect}: the host turns it into its 404 answer.
 */
export class DocumentNotFound extends Error {
  constructor() {
    super('document not found');
    this.name = 'DocumentNotFound';
    Object.setPrototypeOf(this, DocumentNotFound.prototype);
  }
}
