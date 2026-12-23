/**
 * Resolves when a response is over, including one that was over before anybody asked.
 *
 * `finish` and `close` are emitted once. A request whose client went away while the middleware chain
 * was still awaiting something has already emitted `close`, and a listener added afterwards is never
 * called: a tenant scope waiting on it kept its database connection until the process restarted, and
 * a browser cancelling a page of thumbnails was enough to empty the whole pool.
 */
export class ResponseEnd {
  static wait(res: any): Promise<void> {
    return new Promise<void>((resolve) => {
      if (res.closed || res.destroyed || res.writableFinished) {
        resolve();
        return;
      }
      res.on('finish', resolve);
      res.on('close', resolve);
    });
  }
}
