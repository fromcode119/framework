import http from 'http';
import { RequestSurfaceUtils, TenantRouteMap } from '@fromcode119/core';

/**
 * A host the operator set to "Redirect to primary host": answered at the edge, so pages, files and the
 * sitemap all move alike. 308 keeps the method and body, so a form or a callback sent to the old name
 * arrives as it was sent.
 *
 * A site shown under a path of another site (`example.com/de`) has its pages there only: its own host sends
 * them on. Its api stays reachable on the host, for what was registered with that address.
 */
export class GatewayHostRedirect {
  /** Answers the redirect when the request's host is set to it; false when the host serves requests itself. */
  static answered(map: TenantRouteMap | null, host: string, req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const location = GatewayHostRedirect.locationFor(map, host, req);
    if (!location) return false;
    res.writeHead(308, { Location: location, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Moved.');
    return true;
  }

  /** The address to send this request to, or null when its host serves requests itself. */
  static locationFor(map: TenantRouteMap | null, host: string, req: http.IncomingMessage): string | null {
    const route = map?.resolve(host);
    const shown = route?.publicAddress && !RequestSurfaceUtils.isApiPathOnAppHost(String(req.url || '/')) ? route.publicAddress : '';
    const to = route?.redirectHost || shown;
    if (!to) return null;
    const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const secure = forwarded ? forwarded === 'https' : (req.socket as { encrypted?: boolean }).encrypted === true;
    const path = String(req.url || '/');
    // An absolute-form or `//other.host` request target must not choose where the visitor goes.
    return `${secure ? 'https' : 'http'}://${to}${path.startsWith('/') ? path : '/'}`;
  }
}
