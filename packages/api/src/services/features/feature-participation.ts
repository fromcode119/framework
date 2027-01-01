import { Request, Response } from 'express';
import { FeatureAccess, FeatureComparisonStore, FeaturePerson, IOpenFeaturesSettings, Logger, NetworkAddressUtils, PluginManager, RateLimiter, RequestContextUtils, RequestSurfaceUtils, VisitorPass, VisitorPassState } from '@fromcode119/core';
import { ApiUrlUtils } from '@api/utils/url';

/** What a page is told about the features open to whoever asks for it, and their part in what is shown to only some. */
export class FeatureParticipation {
  private static readonly logger = new Logger({ namespace: 'features' });
  /** New passes one subscriber (an IPv4 address, an IPv6 /64) may be given in an hour: enough for a shared office or phone network, too few to decide a comparison by script. */
  private static readonly PASSES_AN_HOUR = 60;
  private readonly given = new RateLimiter(FeatureParticipation.PASSES_AN_HOUR, 60 * 60 * 1000);
  private readonly access: FeatureAccess;
  private readonly comparisons: FeatureComparisonStore;
  private readonly passes: VisitorPass;

  constructor(manager: PluginManager) {
    this.access = new FeatureAccess(manager as any);
    this.comparisons = new FeatureComparisonStore((manager as any).db);
    this.passes = new VisitorPass(manager as any);
  }

  /** `personal` is true when the answer is for this one person, so nothing between may keep it. */
  async settings(req: Request): Promise<{ features: IOpenFeaturesSettings; personal: boolean }> {
    const userId = FeatureParticipation.userId(req);
    const [open, used] = await Promise.all([this.access.openTo(userId), this.access.hasParts()]);
    this.seen(req);
    const pass = userId ? null : VisitorPassState.resolve(used, Boolean(RequestContextUtils.getVisitorPass()));
    return { features: { open, ...(userId ? { own: true } : {}), ...(pass ? { pass: String(pass.value) } : {}) }, personal: used || Boolean(userId) || Boolean(pass) };
  }

  /**
   * Counts whoever opened a page in the comparisons that run. The page does not wait for it: a count that fails is
   * tried again with their next page. Whoever works in the console is not a visitor.
   */
  seen(req: Request): void {
    if (RequestSurfaceUtils.isAdminRequestContext(req)) return;
    this.comparisons.seen(FeaturePerson.of(FeatureParticipation.userId(req)))
      .catch((error) => FeatureParticipation.logger.warn(`A visitor was not counted: ${error instanceof Error ? error.message : String(error)}`));
  }

  /** The visitor agreed to be counted, or took it back. A pass is given only while it is of use, and never to a console. */
  async takePart(req: Request, res: Response, agreed: boolean): Promise<boolean> {
    const held = Boolean(RequestContextUtils.getVisitorPass());
    const gives = agreed && !RequestSurfaceUtils.isAdminRequestContext(req) && (await this.access.hasParts()) && (held || this.given.check(FeatureParticipation.subscriber(req)));
    const options = {
      httpOnly: true, sameSite: 'lax' as const, path: '/', secure: process.env.NODE_ENV === 'production' && ApiUrlUtils.isHttps(req), domain: ApiUrlUtils.getCookieDomain(req),
    };
    if (gives && !held) res.cookie(VisitorPass.COOKIE, await this.passes.issue(), { ...options, maxAge: VisitorPass.MAX_AGE_MS });
    if (!gives && held) res.clearCookie(VisitorPass.COOKIE, options);
    return gives;
  }

  /** Whoever has no public address (a request from inside the platform's own network) shares one count. */
  private static subscriber(req: Request): string {
    return NetworkAddressUtils.subscriber(NetworkAddressUtils.resolveClientIp(req as any)) || 'unknown';
  }

  private static userId(req: Request): unknown {
    return (req as { user?: { id?: unknown } }).user?.id;
  }
}
