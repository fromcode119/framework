import { McpToolRegistry } from '@fromcode119/mcp';
import { IOAuthGrantSigner } from '@api/controllers/oauth/interfaces/oauth-grant-signer.interface';

export interface IOAuthRoutesContext {
  /** The same registry the MCP surface reads, so the scope vocabulary is the token picker's. */
  registry: McpToolRegistry;
  db: any;
  auth: IOAuthGrantSigner & { guard(roles?: string[]): (req: any, res: any, next: any) => void };
  /** The display name of an extension by slug, '' when the namespace is not an extension's. */
  extensionName(slug: string): string;
  tenants: { get(id: string): Promise<{ primaryHost: string; slug: string } | null> };
  memberships: { isPlatformAdminAccount(userId: string): Promise<boolean> };
}
