/**
 * Refuses an app's session on a route that hands out another way in: a console's session, a hand-off to a
 * workspace's console, an API key. An app's session can last far longer than the console allows and carries
 * nothing of the console's, so it is never exchanged for something that does.
 */
export class NotAppSessionRoute {
  static guard(req: any, res: any, next: any): void {
    if (req?.user?.appSession === true) {
      res.status(403).json({ error: 'app_session' });
      return;
    }
    next();
  }
}
