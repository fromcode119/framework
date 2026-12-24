/** What the storefront's middleware learns about a host from `/system/frontend`, cached per host. */
export interface ISiteProxyVerdict {
  /** This visitor may be served the site (published, or the visitor previews it). */
  readable: boolean;
  /** What a closed site tells this visitor, as its operator wrote it; '' when nothing was written. */
  holdingMessage?: string;
  /** The page the site's theme draws for that; absent when it draws none. */
  holdingPage?: string;
  /** The Content-Security-Policy its pages carry: set for a site whose theme the site uploaded. */
  contentSecurityPolicy: string | null;
  /** Set when this site shares a sign-in with its circle. */
  circle: { siteId: string; recognition: string } | null;
}
