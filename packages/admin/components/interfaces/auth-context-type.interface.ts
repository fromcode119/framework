import { IUser } from '@/components/interfaces/user.interface';

/**
 * The value published on the auth context by `AuthProviderView` — mirrors its provider literal
 * `{ user, isLoading, login, logout }` and the exact method signatures behind it, so consumers
 * see the real contract rather than a widened guess.
 */
export interface IAuthContextType {
  user: IUser | null;
  isLoading: boolean;
  /**
   * The server refused this session on THIS host — a 401/403 from `/auth/security` while a readable
   * user cookie said otherwise. It is a distinct answer from `user: null`: "we never had one" sends
   * you to login, "the one we had is not valid here" can also mean a workspace domain your account
   * is not a member of, which deserves saying so rather than a login form you would pass and still
   * be refused by.
   */
  sessionRejected: boolean;
  /** `returnTo`: a path on this console to open instead of the start page (see `AdminReturnPath`). */
  login: (token: string | undefined, userData: IUser, returnTo?: string) => void;
  logout: () => Promise<void>;
  /**
   * Re-read the client login signal and drop the identity if it is gone.
   *
   * Cheap and synchronous — a cookie read, no request. Called on navigation and when the tab regains
   * focus, because the identity is otherwise a snapshot taken at mount that outlives the session it
   * describes.
   */
  revalidate: () => void;
}
