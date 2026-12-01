export interface IUser {
  id: string | number;
  email: string;
  roles?: string[] | string;
  firstName?: string;
  lastName?: string;
  createdAt?: string;
  accountStatus?: string;
  forcePasswordReset?: boolean;
  /** False while the account has not proved its email (it cannot sign in until it does). */
  emailVerified?: boolean;
}
