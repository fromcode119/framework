/** One account as far as its scope is concerned. */
export class ScopedAccount {
  constructor(
    readonly id: string,
    readonly email: string,
    readonly username: string,
    readonly scope: string,
    /** May enter a console: the platform owner, or any membership with a role that opens one. */
    readonly staff: boolean,
    /** The sites it is a member of. */
    readonly siteIds: string[],
  ) {}
}
