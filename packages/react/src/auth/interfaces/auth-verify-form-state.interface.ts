import { AuthVerifyStatus } from '@react/auth/enums/auth-verify-status.enum';

export interface IAuthVerifyFormState {
  status: AuthVerifyStatus;
  error: string;
  email: string;
  resending: boolean;
  resendNotice: string;
  resendError: string;
  /** The workspace this confirmation created, when the sign-up asked for one. */
  workspaceUrl: string;
  /** The address of the website the sign-up created; empty when it created none. */
  siteUrl: string;
  siteHeld: boolean;
  /** When that website is promised for, as the site writes days; empty when no day was promised. */
  readyDay: string;
  /** The address a new link was sent to, once one was; the page then says to look there. */
  sentTo: string;
  /** The link was used or left too long, as opposed to a confirmation that failed. */
  linkSpent: boolean;
}
