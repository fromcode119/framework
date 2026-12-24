import { EdgeSiteRules } from '@core/security/edge/edge-site-rules';

/**
 * What the gateway enforces in front of the apps, as the admin set it (Settings → Security → Edge
 * protection). Built by the api from the settings and carried to the gateway with the routing map.
 *
 * `underAttack` lists the sites whose visitors must pass a browser check; `null` in it means the
 * platform's own hosts. The rest describes the check itself, the same for every site.
 */
export class EdgeProtection {
  static readonly NONE = new EdgeProtection([], 0, [], '', '', 0, false, [], [], [], 0, 0);

  constructor(
    readonly underAttack: ReadonlyArray<string | null>,
    readonly clearanceMinutes: number,
    readonly exemptPaths: readonly string[],
    readonly title: string,
    readonly message: string,
    /** Requests per visitor per minute across every site; 0 = no limit. */
    readonly rateLimitPerMinute: number = 0,
    /** Refuse requests carrying a known attack, a blocked path or a blocked tool. */
    readonly blockAttackPatterns: boolean = false,
    readonly blockedPaths: readonly string[] = [],
    readonly blockedAgents: readonly string[] = [],
    /** Country and address rules: the platform's entry (tenantId null) and any site's own. */
    readonly siteRules: readonly EdgeSiteRules[] = [],
    /** Refusals for an attack, blocked path or tool within ten minutes before an address is stopped; 0 = never. */
    readonly scannerBanAfter: number = 0,
    /** Minutes a stopped address is refused on every site. */
    readonly scannerBanMinutes: number = 0,
    /** The page a visitor over the request limit sees: its heading and its message. */
    readonly busyTitle: string = '',
    readonly busyMessage: string = '',
  ) {}

  /** The rules for this site: its own entry, else the platform's, else none. */
  rulesFor(tenantId: string | null): EdgeSiteRules {
    return this.siteRules.find((rules) => rules.tenantId === (tenantId ?? null))
      ?? this.siteRules.find((rules) => rules.tenantId === null)
      ?? new EdgeSiteRules(tenantId ?? null, [], [], []);
  }

  /** Whether the hosts of this site (null: the platform's own) are under attack mode. */
  isUnderAttack(tenantId: string | null): boolean {
    return this.underAttack.includes(tenantId ?? null);
  }

  /** Whether this request path is one the check never applies to. */
  isExempt(pathname: string): boolean {
    const path = String(pathname || '/');
    return this.exemptPaths.some((prefix) => prefix.length > 0 && path.startsWith(prefix));
  }

  toJSON(): Record<string, unknown> {
    return {
      underAttack: [...this.underAttack],
      clearanceMinutes: this.clearanceMinutes,
      exemptPaths: [...this.exemptPaths],
      title: this.title,
      message: this.message,
      rateLimitPerMinute: this.rateLimitPerMinute,
      blockAttackPatterns: this.blockAttackPatterns,
      blockedPaths: [...this.blockedPaths],
      blockedAgents: [...this.blockedAgents],
      siteRules: this.siteRules.map((rules) => rules.toJSON()),
      scannerBanAfter: this.scannerBanAfter,
      scannerBanMinutes: this.scannerBanMinutes,
      busyTitle: this.busyTitle,
      busyMessage: this.busyMessage,
    };
  }

  static fromJson(raw: unknown): EdgeProtection {
    const value = (raw ?? {}) as Record<string, unknown>;
    const list = (entry: unknown): unknown[] => (Array.isArray(entry) ? entry : []);
    const minutes = Number(value.clearanceMinutes);
    const limit = Number(value.rateLimitPerMinute);
    const positive = (entry: unknown): number => (Number.isFinite(Number(entry)) && Number(entry) > 0 ? Math.floor(Number(entry)) : 0);
    return new EdgeProtection(
      list(value.underAttack).map((id) => (id === null ? null : String(id))),
      Number.isFinite(minutes) && minutes > 0 ? minutes : 0,
      list(value.exemptPaths).map((path) => String(path)),
      String(value.title ?? ''),
      String(value.message ?? ''),
      Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0,
      value.blockAttackPatterns === true,
      list(value.blockedPaths).map((path) => String(path)),
      list(value.blockedAgents).map((agent) => String(agent)),
      list(value.siteRules).map((rules) => EdgeSiteRules.fromJson(rules)),
      positive(value.scannerBanAfter),
      positive(value.scannerBanMinutes),
      String(value.busyTitle ?? ''),
      String(value.busyMessage ?? ''),
    );
  }
}
