import { unstable_noStore as noStore } from 'next/cache';
import { PublicRouteProxy } from '@fromcode119/document-plan';
// The document logic reads the api through the storefront host; loading the seam configures it.
import '@/lib/server-api/server-api';

/** Serves /sitemap.xml from the manifest-declared public-route registry. */
export class SitemapRoute {
  static async GET(): Promise<Response> {
    // The answer is the plugin's, read now and never stored.
    noStore();
    return PublicRouteProxy.getResponse('sitemap.xml');
  }
}
