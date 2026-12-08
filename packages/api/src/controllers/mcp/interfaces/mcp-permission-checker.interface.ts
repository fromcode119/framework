/**
 * Whether the roles IN EFFECT for a request — the caller's roles on the site it acts in, which the auth
 * gate narrows from the membership for a session and for a key alike — carry a permission. Never the
 * account's global roles: an account may be an administrator of one site and a customer of another.
 */
export interface IMcpPermissionChecker {
  hasPermissionForRoles(roles: string[], permission: string): Promise<boolean>;
}
