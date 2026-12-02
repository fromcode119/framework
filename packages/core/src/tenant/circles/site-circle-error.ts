/** A circle change that was refused, with the HTTP status that says why. */
export class SiteCircleError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = 'SiteCircleError';
  }
}
