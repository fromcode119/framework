/** One site the account is used on, as the deletion choices name it. */
export class AccountDeletionSite {
  private constructor(
    readonly host: string,
    readonly current: boolean,
  ) {}

  static list(raw: unknown): AccountDeletionSite[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry: any) => new AccountDeletionSite(String(entry?.host ?? ''), entry?.current === true)).filter((site) => site.host);
  }
}
