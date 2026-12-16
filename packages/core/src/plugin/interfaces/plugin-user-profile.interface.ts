/** What an extension may know about one account of its site. */
export interface IPluginUserProfile {
  id: any;
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  roles: string[];
  /** When the account was made (ISO), `null` when that was not recorded. */
  createdAt: string | null;
}
