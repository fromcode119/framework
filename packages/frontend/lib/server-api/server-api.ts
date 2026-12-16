import { ServerApi } from '@fromcode119/document-plan';
import { StorefrontServerApiHost } from '@/lib/storefront-server-api-host';

/**
 * The storefront's server api seam: the shared `ServerApi` with this host's transport and request reader
 * in place. Loading this module configures the host, so every file that reaches the api through it —
 * in Next, and in the direct server alike — has one before its first call.
 */
export class ServerApiUtils extends ServerApi {
  static {
    StorefrontServerApiHost.configure();
  }
}
