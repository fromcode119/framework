/**
 * The session could not be checked: the store it is kept in did not answer. It says nothing about the
 * session itself, so nobody is signed out over it. The request is refused as "try again", and the
 * session's cookie stays.
 */
export class SessionCheckUnavailableError extends Error {
  constructor() {
    super('The session could not be checked');
    this.name = 'SessionCheckUnavailableError';
  }
}
