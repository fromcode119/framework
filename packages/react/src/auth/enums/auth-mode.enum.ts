import { Enum } from '@fromcode119/react-class-components';
import { AppPathConstants, FrameworkPageRecipe, RouteConstants } from '@fromcode119/core/client';

/**
 * The auth surface (login / register / forgot / reset / the two email confirmations) as a method-bearing reactor `Enum`. It is a UI-only
 * routing discriminator — never persisted or JSON-serialized; the value only maps to/from a URL PATH SEGMENT.
 * Each member owns its `path`, so the mode↔path mapping (previously duplicated across `readModeFromUrl` and
 * `pathForMode`) lives in one place.
 */
export class AuthMode extends Enum {
  static readonly LOGIN = new AuthMode('login', RouteConstants.SEGMENTS.LOGIN, FrameworkPageRecipe.LOGIN);
  static readonly REGISTER = new AuthMode('register', RouteConstants.SEGMENTS.REGISTER, FrameworkPageRecipe.REGISTER);
  static readonly FORGOT = new AuthMode('forgot', RouteConstants.SEGMENTS.FORGOT_PASSWORD, FrameworkPageRecipe.FORGOT_PASSWORD);
  static readonly RESET = new AuthMode('reset', RouteConstants.SEGMENTS.RESET_PASSWORD, FrameworkPageRecipe.RESET_PASSWORD);
  static readonly VERIFY = new AuthMode('verify', RouteConstants.SEGMENTS.VERIFY_EMAIL, FrameworkPageRecipe.VERIFY_EMAIL);
  static readonly EMAIL_CHANGE = new AuthMode('emailChange', AppPathConstants.AUTH.VERIFY_EMAIL_CHANGE, FrameworkPageRecipe.VERIFY_EMAIL_CHANGE);
  static readonly DETAILS = new AuthMode('details', AppPathConstants.AUTH.YOUR_DETAILS, FrameworkPageRecipe.YOUR_DETAILS);
  static readonly YOUR_EMAIL = new AuthMode('yourEmail', AppPathConstants.AUTH.YOUR_EMAIL, FrameworkPageRecipe.YOUR_EMAIL);

  private constructor(
    value: string,
    readonly path: string,
    /** The page recipe a site page for this surface carries (`FrameworkPageDesigns` renders it). */
    readonly recipe: string,
  ) {
    super(value);
  }

  /** Every surface, for the page-design registration and the storefront's path table. */
  static all(): AuthMode[] {
    return [AuthMode.LOGIN, AuthMode.REGISTER, AuthMode.FORGOT, AuthMode.RESET, AuthMode.VERIFY, AuthMode.EMAIL_CHANGE, AuthMode.DETAILS, AuthMode.YOUR_EMAIL];
  }

  /** The surface a page recipe names, or null for a recipe that is not an auth surface. */
  static fromRecipe(recipe: unknown): AuthMode | null {
    const value = String(recipe || '').trim();
    return AuthMode.all().find((mode) => mode.recipe === value) ?? null;
  }

  /** Token links (reset, verify, the new address) are fresh actions even for a signed-in visitor. */
  get isTokenLink(): boolean {
    return this === AuthMode.RESET || this === AuthMode.VERIFY || this === AuthMode.EMAIL_CHANGE;
  }

  /** Surfaces a signed-in visitor still sees, instead of being told they are signed in. */
  get isForSignedIn(): boolean {
    return this.isTokenLink || this === AuthMode.DETAILS;
  }

  /** Resolve the mode from a URL pathname (suffix match, or `/your-email/<provider>`); defaults to LOGIN. */
  static fromPath(pathname: string): AuthMode {
    const path = String(pathname || '');
    if (path.includes(`${AuthMode.YOUR_EMAIL.path}/`)) return AuthMode.YOUR_EMAIL;
    for (const mode of [AuthMode.REGISTER, AuthMode.FORGOT, AuthMode.RESET, AuthMode.VERIFY, AuthMode.EMAIL_CHANGE, AuthMode.DETAILS]) {
      if (path.endsWith(mode.path)) return mode;
    }
    return AuthMode.LOGIN;
  }
}
