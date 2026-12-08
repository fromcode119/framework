/** An authenticated principal (user or API key). */
export interface IUser {
  id: string;
  email: string;
  roles: string[];
  jti?: string;
  isApiKey?: boolean;
  /** Set only for a key an outside app obtained through the consent page: the api areas it may reach. */
  appScopes?: string[];
}
