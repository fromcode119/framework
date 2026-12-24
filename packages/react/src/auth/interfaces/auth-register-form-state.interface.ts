export interface IAuthRegisterFormState {
  /** The name of the workspace sign-up creates, when the site's sign-up creates one. */
  workspaceName: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
  /** The stored form of the typed birth date; '' for none, null while what is typed is not a real date. */
  birthDate: string | null;
  loading: boolean;
  error: string;
  verificationPending: boolean;
  /** The account exists but its confirmation email did not leave: the page must say so, not "check your inbox". */
  emailNotSent: boolean;
  resending: boolean;
  resendError: string;
  sentAgain: boolean;
}
