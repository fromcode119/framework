export interface IAuthSocialSignInProps {
  /**
   * The providers the server already listed for this page (`GET /auth/sso/providers`, as answered).
   * Given, the buttons are part of the first paint; absent, they are asked for after mounting.
   */
  listed?: unknown;
}
