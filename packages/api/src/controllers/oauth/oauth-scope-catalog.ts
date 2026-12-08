import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';
import { IOAuthScopeSource } from '@api/controllers/oauth/interfaces/oauth-scope-source.interface';
import { IOAuthScopeReach } from '@api/controllers/oauth/interfaces/oauth-scope-reach.interface';

/**
 * The scopes an app may ask for: the SAME vocabulary a hand-made key's scope picker offers — a tool
 * namespace (`<namespace>.*`) or one tool by name — so an approved app holds nothing a key made in
 * Settings could not. A namespace is an extension's slug (the tool registry refuses any other prefix),
 * which is how the consent page can name the extension a scope opens.
 */
export class OAuthScopeCatalog {
  static readonly MAX_SCOPES = 20;

  constructor(private readonly source: IOAuthScopeSource) {}

  /** Every namespace scope on offer — what the metadata documents advertise. */
  supported(req: unknown): string[] {
    return [...new Set(this.source.toolNames(req).map((name) => `${name.split('.')[0]}.*`))].sort();
  }

  /** The requested `scope` parameter, validated; refuses an empty request rather than inventing a default. */
  parse(raw: string, req: unknown): string[] {
    const requested = [...new Set(String(raw || '').split(/\s+/).map((s) => s.trim()).filter(Boolean))];
    if (!requested.length) throw new OAuthError(OAuthErrorCode.INVALID_SCOPE, 'The app did not say what it needs: the scope parameter is required.');
    if (requested.length > OAuthScopeCatalog.MAX_SCOPES) throw new OAuthError(OAuthErrorCode.INVALID_SCOPE, `At most ${OAuthScopeCatalog.MAX_SCOPES} scopes may be requested.`);
    const tools = new Set(this.source.toolNames(req));
    const groups = new Set(this.supported(req));
    const unknown = requested.filter((scope) => !groups.has(scope) && !tools.has(scope));
    if (unknown.length) throw new OAuthError(OAuthErrorCode.INVALID_SCOPE, `Not offered on this site: ${unknown.join(', ')}.`);
    return requested;
  }

  /** What the consent page states for one scope: the extension it opens, when it is one. */
  describe(scope: string): { scope: string; extension: string; whole: boolean } {
    const whole = scope.endsWith('.*');
    return { scope, extension: this.source.extensionName(scope.split('.')[0]), whole };
  }

  /**
   * Each scope as far as THIS person reaches into it: how many of its actions their account may use.
   * A key never does more than its owner — every tool call checks the owner's permission again — so
   * an administrator's approval opens more than an ordinary account's, and a scope where the account
   * may use nothing is shown as such and left out of the key.
   */
  async reach(scopes: string[], req: unknown, may: (permission: string) => Promise<boolean>): Promise<IOAuthScopeReach[]> {
    const tools = this.source.tools(req);
    const answers = new Map<string, Promise<boolean>>();
    const allowed = (permission: string) => {
      if (!answers.has(permission)) answers.set(permission, may(permission).catch(() => false));
      return answers.get(permission) as Promise<boolean>;
    };
    return Promise.all(scopes.map(async (scope) => {
      const inScope = tools.filter((tool) => (scope.endsWith('.*') ? tool.name.startsWith(scope.slice(0, -1)) : tool.name === scope));
      const usable = (await Promise.all(inScope.map((tool) => allowed(tool.permission)))).filter(Boolean).length;
      return { ...this.describe(scope), usable, total: inScope.length };
    }));
  }
}
