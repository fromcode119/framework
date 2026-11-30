import type { AuthVerifyStatus } from '@react/auth/enums/auth-verify-status.enum';

export interface IAuthVerifyFormState {
  status: AuthVerifyStatus;
  error: string;
  email: string;
  resending: boolean;
  resendNotice: string;
  resendError: string;
  /** The workspace this confirmation created, when the sign-up asked for one. */
  workspaceUrl: string;
}
