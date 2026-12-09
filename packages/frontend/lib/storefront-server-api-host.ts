import { cache } from 'react';
import { HttpApiTransport, RequestScope, ServerApiHost } from '@fromcode119/document-plan';
import { NextRequestContext } from '@/lib/next-request-context';

/**
 * The storefront's host for the server api seam: the api over HTTP, the visitor read through Next's
 * request accessors (real in Next, shimmed in the direct server), and Next's own control-flow signals —
 * `DYNAMIC_SERVER_USAGE` during a static prerender and the `NEXT_*` digests of `redirect()` /
 * `notFound()` — which are not transport failures and must reach Next untouched. Swallowing the bailout
 * is what let build-time prerenders capture an empty config, and wrapping it fails the build outright.
 *
 * Outside a request scope (a server component render), the request memo keeps the one React `cache()` gives it.
 */
export class StorefrontServerApiHost {
  static configure(): void {
    RequestScope.configureOutsideScope(cache);
    ServerApiHost.configure({
      transport: new HttpApiTransport(),
      context: new NextRequestContext(),
      isControlFlow: StorefrontServerApiHost.isNextControlFlow,
    });
  }

  private static isNextControlFlow(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const digest = (error as { digest?: unknown }).digest;
    if (typeof digest !== 'string') return false;
    return digest === 'DYNAMIC_SERVER_USAGE' || digest.startsWith('NEXT_');
  }
}
