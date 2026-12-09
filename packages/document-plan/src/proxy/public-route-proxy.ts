import { ServerApiPaths } from '../server-api/server-api-paths';
import { ServerApiUnreachableError } from '../server-api/server-api-unreachable-error';
import { ServerApi } from '../server-api/server-api';
import { ServerApiHost } from '../server-api/server-api-host';
import { PublicRouteDefinition } from './public-route-definition';
import { RobotsConstants } from '@fromcode119/core/constants/robots.constants';

/**
 * A root file a plugin declares (`robots.txt`, `sitemap.xml`, `llms.txt`, a `.well-known` file), answered
 * from the plugin's own route. Never stored: the host serves every answer as dynamic.
 */
export class PublicRouteProxy {
  private static readonly DEFAULT_CONTENT_TYPE = 'text/plain; charset=utf-8';
  /**
   * A root file (`llms.txt`, a feed) is served from the SITE's own origin, unlike the plugin route it
   * comes from. Whatever type the plugin answered with, it is never a page that runs: sandboxed, with
   * nothing it may load. A feed reader ignores this; a browser that would otherwise render an HTML or
   * XHTML answer as a live page on the site does not run it.
   */
  static readonly POLICY = "sandbox; default-src 'none'";
  private static readonly FORWARDED_HEADERS = [
    'cache-control',
    'content-type',
    'etag',
    'expires',
    'last-modified',
    'x-robots-tag',
  ];

  static async getResponse(path: string): Promise<Response> {
    let route: PublicRouteDefinition | null;
    try {
      route = await PublicRouteProxy.resolveRoute(path);
    } catch (error) {
      // The plugin route table was unreachable, so we cannot know whether this path is a real
      // public route. Answering 404 here would delist a live sitemap.xml/robots.txt.
      if (!(error instanceof ServerApiUnreachableError)) throw error;
      return new Response('Upstream public route table unavailable', {
        status: 502,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    if (!route) {
      return new Response('Not found', {
        status: 404,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    const response = await ServerApi.serverFetchResponse(
      ServerApiPaths.buildPluginPath(route.pluginSlug, route.targetPath),
      { headers: await PublicRouteProxy.createUpstreamRequestHeaders() },
    );

    if (!response) {
      return new Response('Upstream public route unavailable', {
        status: 502,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    return new Response(await response.text(), {
      status: response.status,
      headers: PublicRouteProxy.createForwardHeaders(response.headers, route.contentType),
    });
  }

  private static async resolveRoute(path: string): Promise<PublicRouteDefinition | null> {
    const normalizedPath = PublicRouteProxy.normalizePath(path);
    if (!normalizedPath) {
      return null;
    }

    const metadataPath = ServerApiPaths.buildSystemFrontendPath();
    const metadata = (await ServerApi.serverFetchJsonOutcome(metadataPath)).valueOrThrow(metadataPath) as Record<string, unknown> | null;
    const plugins = Array.isArray(metadata?.plugins) ? metadata.plugins as Array<Record<string, unknown>> : [];

    for (const plugin of plugins) {
      const pluginSlug = String(plugin?.slug || '').trim();
      const ui = plugin?.ui as Record<string, unknown> | undefined;
      const publicRoutes = Array.isArray(ui?.publicRoutes) ? ui?.publicRoutes as Array<Record<string, unknown>> : [];

      for (const route of publicRoutes) {
        if (PublicRouteProxy.normalizePath(route?.path) !== normalizedPath) {
          continue;
        }

        return new PublicRouteDefinition(
          pluginSlug,
          normalizedPath,
          PublicRouteProxy.normalizePath(route?.targetPath) || normalizedPath,
          String(route?.contentType || '').trim() || PublicRouteProxy.DEFAULT_CONTENT_TYPE,
        );
      }
    }

    return null;
  }

  private static createForwardHeaders(headers: Headers, fallbackContentType: string): Headers {
    const forwarded = new Headers();

    for (const header of PublicRouteProxy.FORWARDED_HEADERS) {
      const value = headers.get(header);
      if (value) {
        forwarded.set(header, value);
      }
    }

    if (!forwarded.has('content-type')) {
      forwarded.set('content-type', fallbackContentType || PublicRouteProxy.DEFAULT_CONTENT_TYPE);
    }
    forwarded.set('content-security-policy', PublicRouteProxy.POLICY);
    forwarded.set('x-content-type-options', 'nosniff');

    return forwarded;
  }

  private static async createUpstreamRequestHeaders(): Promise<Headers | undefined> {
    const visitor = ServerApiHost.context();
    const forwardedHeaders = new Headers();
    // The plugin's route stands in for the site's own file here, so the api must not mark it unindexable.
    forwardedHeaders.set(RobotsConstants.PUBLIC_FILE_HEADER, '1');
    const publicHost = PublicRouteProxy.normalizeHeaderValue(
      await visitor.header('x-forwarded-host') || await visitor.header('host'),
    );
    const publicProto = PublicRouteProxy.normalizeHeaderValue(
      await visitor.header('x-forwarded-proto'),
    );

    if (publicHost) {
      forwardedHeaders.set('host', publicHost);
      forwardedHeaders.set('x-forwarded-host', publicHost);
    }

    if (publicProto) {
      forwardedHeaders.set('x-forwarded-proto', publicProto);
    }

    return Array.from(forwardedHeaders.keys()).length > 0 ? forwardedHeaders : undefined;
  }

  private static normalizeHeaderValue(value: string | null): string {
    return String(value || '').split(',')[0].trim();
  }

  private static normalizePath(value: unknown): string {
    return String(value || '').trim().replace(/^\/+/, '');
  }
}