/**
 * Routes that only a PERSON may use, signed in to the console — never an API key, however wide.
 *
 * A key acts for its owner within its own limits. On these routes it could step outside them: approve
 * an outside app's consent page and receive a key wider than itself, or mint and revoke keys. So a
 * request that carries a key is refused here, before the route's role guard is even consulted.
 */
export class SessionOnlyRoute {
  static guard(req: any, res: any, next: any): void {
    if (req?.user?.isApiKey === true) {
      res.status(403).json({ error: 'forbidden', error_description: 'Only a person signed in to the console can do this.' });
      return;
    }
    next();
  }
}
