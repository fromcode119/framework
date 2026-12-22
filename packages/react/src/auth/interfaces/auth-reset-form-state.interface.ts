export interface IAuthResetFormState {
  token: string;
  password: string;
  confirm: string;
  loading: boolean;
  done: boolean;
  error: string;
  /** The link itself is the problem, so the way on is a new one. */
  linkSpent: boolean;
}
