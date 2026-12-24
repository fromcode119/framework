/**
 * Reading from a server that is being replaced.
 *
 * During an update the api, or the process behind one part of it, is away for some seconds. A page opened
 * in that moment used to show the failure as its answer and stay that way. A READ is asked again instead
 * until the server is back. A write never is: it may have been carried out before the answer was lost.
 */
export class ServerRestartWait {
  /** Between the attempts; about twenty seconds in all, then the failure is shown as it is. */
  static readonly PAUSES_MS: readonly number[] = [1000, 2000, 3000, 4000, 5000, 5000];

  /** Nothing answered behind the gateway, or the server itself said to come back (`Retry-After`). */
  static isExpected(status: number, retryAfter: string | null): boolean {
    return status === 502 || status === 504 || (status === 503 && Boolean(retryAfter));
  }

  static async read(send: () => Promise<Response>, pauses: readonly number[] = ServerRestartWait.PAUSES_MS): Promise<Response> {
    let response = await send();
    for (const pause of pauses) {
      if (!ServerRestartWait.isExpected(response.status, response.headers.get('retry-after'))) break;
      await new Promise((resolve) => setTimeout(resolve, pause));
      response = await send();
    }
    return response;
  }
}
