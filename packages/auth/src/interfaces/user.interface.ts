/** An authenticated principal (user or API key). */
export interface IUser {
  id: string;
  email: string;
  roles: string[];
  jti?: string;
  isApiKey?: boolean;
  /** A sign-in made by an app: the one kind of session that may be renewed while it is used. */
  appSession?: boolean;
  /** Set only for a key an outside app obtained through the consent page: the api areas it may reach. */
  appScopes?: string[];
}
