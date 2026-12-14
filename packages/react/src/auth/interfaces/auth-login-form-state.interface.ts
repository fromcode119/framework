export interface IAuthLoginFormState {
  email: string;
  password: string;
  loading: boolean;
  error: string;
  /** The password was right but the email was never confirmed: the form offers a new confirmation link. */
  unverified: boolean;
  resending: boolean;
  resendNotice: string;
}
