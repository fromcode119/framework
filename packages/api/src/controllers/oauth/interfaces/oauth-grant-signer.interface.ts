/** The api's own signed-grant primitive (`AuthManager`), which seals an OAuth client id. */
export interface IOAuthGrantSigner {
  generateGrantToken(claims: { userId: string | number; purpose: string; scope: string }, options?: { expiresIn?: any }): Promise<string>;
  verifyGrantToken(token: string, expected: { userId: string | number; purpose: string; scope: string }): Promise<boolean>;
}
