/** An account could not be removed because part of its data could not be erased. */
export class AccountRemovalError extends Error {
  readonly statusCode = 409;

  constructor(readonly failed: string[]) {
    super(`The account was not removed: some of its data could not be erased. ${failed.join('; ')}`);
    this.name = 'AccountRemovalError';
  }
}
