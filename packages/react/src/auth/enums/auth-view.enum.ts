import { Enum } from '@fromcode119/react-class-components';

/** What a sign-in page is showing right now, on its card as `data-auth-view`, so a theme can dress each state. */
export class AuthView extends Enum {
  static readonly LOGIN = new AuthView('login');
  static readonly SIGNED_IN = new AuthView('signed-in');
  static readonly REGISTER = new AuthView('register');
  /** The phone number and birth date still missing after a sign-in through a provider. */
  static readonly DETAILS = new AuthView('details');
  /** The address a provider did not give. */
  static readonly YOUR_EMAIL = new AuthView('your-email');
  static readonly FORGOT = new AuthView('forgot');
  /** A link for a new password was sent. */
  static readonly SENT = new AuthView('sent');
  static readonly RESET = new AuthView('reset');
  static readonly RESET_DONE = new AuthView('reset-done');
  static readonly VERIFYING = new AuthView('verifying');
  /** The confirmation link is waiting in the visitor's inbox. */
  static readonly INBOX = new AuthView('inbox');
  static readonly CONFIRMED = new AuthView('confirmed');
  /** Confirmed, and the website the sign-up asked for is being prepared. */
  static readonly BUILDING = new AuthView('building');
  static readonly EXPIRED = new AuthView('expired');
}
