import { ProxyAction } from '../enums/proxy-action.enum';

/**
 * What the storefront's proxy rules decided for one request, for the host to carry out with its own
 * response objects (`ProxyAction`). `path` is the document route to serve for a rewrite and the path
 * and query to go to for a redirect; `policy` is the Content-Security-Policy a page of the site's theme
 * carries; `response` is the answer itself (the holding page, a 400).
 */
export class ProxyDecision {
  private constructor(
    readonly action: ProxyAction,
    readonly path: string,
    readonly policy: string | null,
    readonly response: Response | null,
  ) {}

  static next(policy: string | null = null): ProxyDecision {
    return new ProxyDecision(ProxyAction.NEXT, '', policy, null);
  }

  static rewrite(path: string, policy: string | null): ProxyDecision {
    return new ProxyDecision(ProxyAction.REWRITE, path, policy, null);
  }

  static redirect(path: string): ProxyDecision {
    return new ProxyDecision(ProxyAction.REDIRECT, path, null, null);
  }

  static respond(response: Response): ProxyDecision {
    return new ProxyDecision(ProxyAction.RESPOND, '', null, response);
  }
}
