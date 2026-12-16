import { AuthVerifyStatus } from '@react/auth/enums/auth-verify-status.enum';

export interface IAuthEmailChangeFormState {
  status: AuthVerifyStatus;
  /** The token from the link, or one the visitor pasted. */
  token: string;
  error: string;
}
