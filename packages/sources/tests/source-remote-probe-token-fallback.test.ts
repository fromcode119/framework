import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SourceRemoteProbeHandlers } from '@sources/http/source-remote-probe-handlers';

/**
 * The edit dialog posts a BLANK token by design — a stored secret is never sent to the browser — so
 * a remote read made while editing has no credential of its own. Before this fallback, reading a
 * private repository's branches failed the moment it was opened for editing, and the field reported
 * "No branches could be read": a statement about the repository for what was really a statement
 * about the request.
 *
 * These tests pin the precedence, because getting it backwards is silent: a freshly typed token is
 * the operator REPLACING one, so it must win over what is stored.
 */
describe('SourceRemoteProbeHandlers — which credential a remote read uses', () => {
  let buildService: any;
  let probes: any;
  let shared: string;

  const STORED_URL = 'https://github.com/fromcode119/plugin-guestbook.git';
  const request = (body: Record<string, unknown>): any => ({ body });

  beforeEach(() => {
    buildService = {
      listBranches: vi.fn(async () => ['main']),
      inspectSource: vi.fn(async () => null),
      resolveStoredToken: vi.fn(async (identity: any, gitUrl: string) =>
        (identity?.slug === 'guestbook' && gitUrl === STORED_URL ? 'stored-token' : undefined)),
    };
    shared = '';
    probes = new SourceRemoteProbeHandlers(buildService, { read: async () => shared } as any) as any;
  });

  it('uses the stored token when the form posts a blank one for a known source', async () => {
    const token = await probes.token(request({ type: 'plugin', slug: 'guestbook', gitSecret: '' }), STORED_URL);

    expect(token).toBe('stored-token');
    expect(buildService.resolveStoredToken).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'guestbook' }),
      STORED_URL,
    );
  });

  it('prefers a freshly typed token, because typing one means replacing it', async () => {
    const token = await probes.token(request({ type: 'plugin', slug: 'guestbook', gitSecret: 'typed-token' }), STORED_URL);

    expect(token).toBe('typed-token');
    expect(buildService.resolveStoredToken).not.toHaveBeenCalled();
  });

  it('has no credential for a source that does not exist yet', async () => {
    const token = await probes.token(request({}), 'https://github.com/org/repo.git');

    expect(token).toBeUndefined();
    expect(buildService.resolveStoredToken).not.toHaveBeenCalled();
  });

  it('uses the shared token for a source that does not exist yet, and never over one of its own', async () => {
    shared = 'shared-token';

    expect(await probes.token(request({}), 'https://github.com/org/repo.git')).toBe('shared-token');
    expect(await probes.token(request({ type: 'plugin', slug: 'guestbook', gitSecret: '' }), STORED_URL)).toBe('stored-token');
  });

  it('treats a whitespace-only token as no token, not as a replacement', async () => {
    const token = await probes.token(request({ type: 'plugin', slug: 'guestbook', gitSecret: '   ' }), STORED_URL);

    expect(token).toBe('stored-token');
  });

  /**
   * Slug and URL both come from the caller. Trusting them to agree would make this endpoint a way
   * to post a stored credential to a host of the caller's choosing — the secret the form refuses to
   * display, leaving the server by another door.
   */
  it('refuses to release a stored token to a repository it was not stored against', async () => {
    const token = await probes.token(
      request({ type: 'plugin', slug: 'guestbook', gitSecret: '' }),
      'https://attacker.example.com/collect.git',
    );

    expect(token).toBeUndefined();
  });
});
