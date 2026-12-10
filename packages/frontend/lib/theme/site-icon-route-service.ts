// The document logic reads the api through the storefront host; loading the seam configures it.
import '@/lib/server-api/server-api';
import { SiteIconFile } from '@fromcode119/document-plan';
import { NextResponse } from 'next/server';
import { SiteIcon, SiteIconChoice } from '@fromcode119/core/client';
import { FrontendPublicFile } from '@/lib/theme/frontend-public-file';

/**
 * Serves a site icon (`/favicon.ico`, `/apple-touch-icon.png`) as `SiteIconFile` decides it: a redirect to the file
 * the site names, else the platform's mark read from this package's `public/`, else 204, so an icon the root layout
 * declares never 404s.
 */
export class SiteIconRouteService {
  static async serve(pick: (icon: SiteIcon) => SiteIconChoice, logLabel: string): Promise<NextResponse | Response> {
    const named = await SiteIconFile.named(pick, logLabel);
    if (named) return SiteIconFile.redirect(named);
    return SiteIconRouteService.platformMark();
  }

  /** Read from disk, never fetched from this server's own public URL — from inside the container that failed. */
  private static async platformMark(): Promise<NextResponse> {
    const mark = await FrontendPublicFile.read(SiteIconFile.PLATFORM_MARK);
    if (!mark) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': SiteIconFile.FILE_CACHE } });
    return new NextResponse(new Uint8Array(mark), {
      status: 200,
      headers: { 'Content-Type': SiteIconFile.PLATFORM_MARK_TYPE, 'Cache-Control': SiteIconFile.FILE_CACHE },
    });
  }
}
