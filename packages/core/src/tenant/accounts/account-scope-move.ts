/** One account changing scope. */
export class AccountScopeMove {
  constructor(readonly userId: string, readonly scope: string) {}
}
