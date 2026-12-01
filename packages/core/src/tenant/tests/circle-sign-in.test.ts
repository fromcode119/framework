import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { CircleHandoffService } from '@core/tenant/circles/sign-in/circle-handoff-service';
import { CircleSessionService } from '@core/tenant/circles/sign-in/circle-session-service';
import { CircleSignInPaths } from '@core/utils/circle-sign-in-paths';

/** Rows in memory, matched and updated the way the raw system-table path does it. */
class Tables {
  private readonly rows = new Map<string, Array<Record<string, any>>>();

  of(table: string): Array<Record<string, any>> {
    if (!this.rows.has(table)) this.rows.set(table, []);
    return this.rows.get(table)!;
  }

  private matching(table: string, where: Record<string, unknown> = {}): Array<Record<string, any>> {
    const column = (key: string): string => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    return this.of(table).filter((row) => Object.entries(where).every(([key, value]) => row[column(key)] === value));
  }

  readonly db = {
    find: async (table: string, options: { where?: Record<string, unknown> } = {}) => this.matching(table, options.where),
    findOne: async (table: string, where: Record<string, unknown>) => this.matching(table, where)[0] ?? null,
    insert: async (table: string, row: Record<string, unknown>) => { this.of(table).push({ ...row }); },
    update: async (table: string, where: Record<string, unknown>, patch: Record<string, unknown>) => {
      const found = this.matching(table, where);
      found.forEach((row) => Object.assign(row, patch));
      return found[0] ?? null;
    },
    delete: async (table: string, where: Record<string, unknown>) => {
      for (const row of this.matching(table, where)) this.of(table).splice(this.of(table).indexOf(row), 1);
    },
  };
}

const later = (): Date => new Date(Date.now() + 60_000);

describe('CircleSessionService', () => {
  const signedInOnTwoSites = async () => {
    const tables = new Tables();
    const sessions = new CircleSessionService(tables.db);
    tables.of(SystemConstants.TABLE.SESSIONS).push({ token_id: 'a', is_revoked: false }, { token_id: 'b', is_revoked: false });
    const opened = await sessions.open('c1', '5', later());
    await sessions.link(opened.session, 'a');
    await sessions.link(opened.session, 'b');
    return { tables, sessions, opened };
  };

  it('is found by its cookie, and the cookie itself is not stored', async () => {
    const { tables, sessions, opened } = await signedInOnTwoSites();

    expect((await sessions.findByToken(opened.token))?.userId).toBe('5');
    expect(JSON.stringify(tables.of(SystemConstants.TABLE.CIRCLE_SESSIONS))).not.toContain(opened.token);
  });

  it('is over for every site once any one of them signs out, for good', async () => {
    const { tables, sessions, opened } = await signedInOnTwoSites();
    const first = tables.of(SystemConstants.TABLE.SESSIONS)[0];
    first.is_revoked = true;

    expect(await sessions.find(opened.session.id)).toBeNull();
    first.is_revoked = false;
    expect(await sessions.find(opened.session.id)).toBeNull();
  });

  it('is over when none of its site sessions is left, as after a removed account', async () => {
    const { tables, sessions, opened } = await signedInOnTwoSites();
    tables.of(SystemConstants.TABLE.SESSIONS).length = 0;

    expect(await sessions.findByToken(opened.token)).toBeNull();
  });

  it('ends with the circle, leaving each site\'s own session in place', async () => {
    const { tables, sessions, opened } = await signedInOnTwoSites();
    await sessions.removeCircle('c1');

    expect(await sessions.find(opened.session.id)).toBeNull();
    expect(tables.of(SystemConstants.TABLE.SESSIONS).map((row) => row.circle_session_id)).toEqual([null, null]);
  });
});

describe('CircleHandoffService', () => {
  const minted = async () => {
    const tables = new Tables();
    const handoffs = new CircleHandoffService(tables.db);
    const code = await handoffs.mint({ siteId: '2', userId: '5', nonce: 'browser', circleSessionId: 's' });
    return { tables, handoffs, code };
  };

  it('works once', async () => {
    const { handoffs, code } = await minted();

    expect((await handoffs.spend(code, '2', 'browser'))?.circleSessionId).toBe('s');
    expect(await handoffs.spend(code, '2', 'browser')).toBeNull();
  });

  it.each([['another site', '3', 'browser'], ['another browser', '2', 'someone else'], ['no browser value', '2', '']])('refuses %s', async (_case, site, nonce) => {
    const { handoffs, code } = await minted();

    expect(await handoffs.spend(code, site, nonce)).toBeNull();
  });

  it('is finished once presented anywhere wrong', async () => {
    const { handoffs, code } = await minted();
    await handoffs.spend(code, '2', 'someone else');

    expect(await handoffs.spend(code, '2', 'browser')).toBeNull();
  });

  it('refuses an expired code', async () => {
    const { tables, handoffs, code } = await minted();
    tables.of(SystemConstants.TABLE.CIRCLE_HANDOFFS)[0].expires_at = new Date(Date.now() - 1);

    expect(await handoffs.spend(code, '2', 'browser')).toBeNull();
  });
});

describe('CircleSignInPaths', () => {
  it.each(['/login', '/register', '/bg/login', '/login?next=%2Fcart', '/pt-BR/register/'])('knows %s is a sign-in page', (path) => {
    expect(CircleSignInPaths.isSignInPage(path)).toBe(true);
  });

  it.each(['/', '/shop/login-bags', '/account', '/blog/login/guide'])('knows %s is not', (path) => {
    expect(CircleSignInPaths.isSignInPage(path)).toBe(false);
  });

  it.each([
    ['/cart', '/cart'],
    ['/login?next=%2Fcart', '/cart'],
    ['/login', '/account'],
    ['/login?next=%2F%2Fevil.test', '/account'],
    ['/login?next=%2Fregister', '/account'],
    ['//evil.test', '/'],
  ])('after signing in from %s goes to %s', (from, to) => {
    expect(CircleSignInPaths.afterSignIn(from)).toBe(to);
  });
});
