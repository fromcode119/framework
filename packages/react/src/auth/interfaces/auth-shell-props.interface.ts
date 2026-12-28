import { AuthMode } from '@react/auth/enums/auth-mode.enum';

/** Props for the framework-default AuthShell host. `mode` overrides URL-based detection. */
export interface IAuthShellProps {
  page?: any;
  mode?: AuthMode;
  /** See `IAuthFormProps.documentLocale`. */
  documentLocale?: string;
  /** See `IAuthFormProps.ssoProviders`. */
  ssoProviders?: unknown;
  /** The provider a person who must still give an address came from (`{ key, label }`). */
  signInProvider?: unknown;
  /** See `IAuthFormProps.signUpPath`. */
  signUpPath?: string;
  /** The site offers sign-in of its own, so a page may link to it (`IFrameworkSitePage` sets it where it matters). */
  siteSignIn?: boolean;
}
