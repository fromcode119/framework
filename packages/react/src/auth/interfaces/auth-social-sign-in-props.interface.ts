export interface IAuthSocialSignInProps {
  /**
   * The providers the server already listed for this page (`GET /auth/sso/providers`, as answered).
   * Given, the buttons are part of the first paint; absent, they are asked for after mounting.
   */
  listed?: unknown;
  /** The same-site path to return to after signing in; absent, the page's own `?next=` or the account page. */
  next?: string;
  /** The business name a sign-up that creates a workspace has typed; carried through the provider for that workspace. */
  workspaceName?: string;
  /** Asked when a provider is chosen; false keeps the visitor on the form (the sign-up still lacks something). */
  canStart?: () => boolean;
  /** The site's own words by translation key, as the form around the buttons has them (`AuthWords`). */
  words?: Record<string, string>;
}
