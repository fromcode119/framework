import { AuthMode } from '@react/auth/enums/auth-mode.enum';

/** Shared props every auth form receives so it can hand control back to the shell for mode switching. */
export interface IAuthFormProps {
  /** Client-side switch to another auth surface (login ⇄ register ⇄ forgot). */
  onSwitchMode?: (mode: AuthMode) => void;
  /**
   * The document locale the route resolved on the server. A server render has no `<html lang>` to read,
   * so without it the server paints English and the browser repaints in the site's language.
   */
  documentLocale?: string;
  /**
   * The site's sign-in providers as the server listed them for this page (`GET /auth/sso/providers`).
   * Given, the provider buttons are in the first paint; absent, the form asks for them after it mounts.
   */
  ssoProviders?: unknown;
  /**
   * The page the sign-in form's sign-up link opens, as the server resolved it for this site. Blank when the
   * site takes no registrations, and then there is no link. Absent (a page that does not say) = `/register`.
   */
  signUpPath?: string;
  /** The site's own words by translation key (`AuthWords`); a key it lacks reads the framework's copy. */
  words?: Record<string, string>;
}
