import { RobotsFile } from '@fromcode119/document-plan';
import { connection } from 'next/server';
// The document logic reads the api through the storefront host; loading the seam configures it.
import '@/lib/server-api/server-api';

/** Serves /robots.txt as `RobotsFile` decides it (the catch-all public-route handler only matches `.xml`). */
export class RobotsRoute {
  static async GET(): Promise<Response> {
    // Opt into dynamic rendering without a route-segment `export const`.
    await connection();
    return RobotsFile.response();
  }
}
