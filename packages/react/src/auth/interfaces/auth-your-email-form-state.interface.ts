export interface IAuthYourEmailFormState {
  email: string;
  /** The digits of the code typed so far. */
  code: string;
  loading: boolean;
  /** The code is on its way to `email`, and the form asks for it. */
  sent: boolean;
  sentAgain: boolean;
  error: string;
}
