import { describe, expect, it } from 'vitest';
import { PlatformRobotsHeaderMiddleware } from '@api/middlewares/platform-robots-header-middleware';
import { RobotsConstants } from '@fromcode119/core/constants/robots.constants';

/**
 * A theme's files are served with no tenant bound on every host, so the platform's refusal used to
 * land on a site's favicon, apple-touch-icon and logo and Google showed no icon for the site.
 */
describe('PlatformRobotsHeaderMiddleware', () => {
  const run = async (path: string) => {
    const sent: Record<string, string> = {};
    const res: any = { setHeader: (name: string, value: string) => { sent[name] = value; } };
    await new Promise<void>((resolve) => new PlatformRobotsHeaderMiddleware().middleware()({ path } as any, res, resolve as any));
    return sent;
  };

  it('leaves a theme icon and a theme public file unmarked', async () => {
    expect(await run('/api/themes/shop/ui/favicon.ico')).toEqual({});
    expect(await run('/api/themes/shop/public/logo.jpg')).toEqual({});
  });

  it('still refuses indexing on any other tenant-less response', async () => {
    expect(await run('/api/v1/anything')).toEqual({ [RobotsConstants.HEADER]: RobotsConstants.REFUSE });
  });
});
