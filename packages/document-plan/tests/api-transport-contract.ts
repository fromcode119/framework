import { afterEach, describe, expect, it } from 'vitest';
import { IRequestContext, ServerApi, ServerApiConfig, ServerApiHost, IApiTransport } from '../src';

/** What the api under test saw. */
export interface IContractCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

/** What the api under test answers. `delayMs` holds the answer back, for the abort case. */
export interface IContractAnswer {
  status: number;
  body?: unknown;
  delayMs?: number;
}

/** One running api for a transport to talk to, answering through `answer` and reporting what it saw in `calls`. */
export interface IApiTransportFixture {
  transport: IApiTransport;
  calls: IContractCall[];
  stop(): Promise<void>;
}

export type ApiTransportFixtureFactory = (answer: (call: IContractCall) => IContractAnswer) => Promise<IApiTransportFixture>;

/** The request a server render is serving: its cookies and headers, as a plain map. */
class ContractVisitor implements IRequestContext {
  constructor(private readonly cookies: Record<string, string>, private readonly headers: Record<string, string>) {}
  async cookie(name: string): Promise<string> { return this.cookies[name] ?? ''; }
  async header(name: string): Promise<string> { return this.headers[name.toLowerCase()] ?? ''; }
}

/**
 * The behaviour every `IApiTransport` must have. It is run against each implementation, so the render
 * cannot tell which one it has: the same paths, the same statuses, the same forwarded identity, the same
 * failure when the api cannot answer in time.
 */
export class ApiTransportContract {
  static define(name: string, start: ApiTransportFixtureFactory): void {
    describe(`api transport contract: ${name}`, () => {
      let fixture: IApiTransportFixture | null = null;
      afterEach(async () => { await fixture?.stop(); fixture = null; });

      const open = async (answer: (call: IContractCall) => IContractAnswer, visitor: IRequestContext = new ContractVisitor({}, {})) => {
        fixture = await start(answer);
        ServerApiHost.configure({ transport: fixture.transport, context: visitor, isControlFlow: () => false });
        return fixture;
      };

      it('names where an api path may be sent and the internal base', async () => {
        const { transport } = await open(() => ({ status: 200, body: {} }));
        expect(transport.prefixes().length).toBeGreaterThan(0);
        expect(transport.prefixes().every((prefix) => prefix.length > 0)).toBe(true);
        expect(typeof transport.internalBase()).toBe('string');
      });

      it('answers a JSON read with the api payload', async () => {
        const { calls } = await open(() => ({ status: 200, body: { hello: 'world' } }));
        const outcome = await ServerApi.serverFetchJsonOutcome('/system/frontend');
        expect(outcome.isUnreachable).toBe(false);
        expect(outcome.value).toEqual({ hello: 'world' });
        expect(calls.map((call) => [call.method, call.path.replace(/^.*?(\/system\/frontend)/, '$1')])).toEqual([['GET', '/system/frontend']]);
      });

      it('hands back the api status as an answer, never as a failure', async () => {
        await open((call) => (call.path.includes('missing') ? { status: 404, body: { error: 'nope' } } : { status: 410, body: {} }));
        const missing = await ServerApi.serverFetchResponseOutcome('/system/resolve?path=missing');
        expect(missing.isUnreachable).toBe(false);
        expect(missing.value?.status).toBe(404);
        const gone = await ServerApi.serverFetchResponseOutcome('/system/resolve?path=gone');
        expect(gone.value?.status).toBe(410);
      });

      it('reports an api that cannot serve (503) as unreachable, not as absent', async () => {
        await open(() => ({ status: 503, body: {} }));
        const outcome = await ServerApi.serverFetchJsonOutcome('/system/frontend');
        expect(outcome.isUnreachable).toBe(true);
      });

      it("forwards the visitor's session, preview cookie and public host, and nothing else of theirs", async () => {
        const visitor = new ContractVisitor(
          { userToken: 'user-1', fc_site_preview: 'prev-1', unrelated: 'x' },
          { 'x-forwarded-host': 'shop.example, proxy.internal', 'x-forwarded-proto': 'https', cookie: 'unrelated=x' },
        );
        const { calls } = await open(() => ({ status: 200, body: {} }), visitor);
        await ServerApi.serverFetchJsonOutcome('/system/frontend');
        const seen = calls[0].headers;
        expect(seen.cookie).toBe('userToken=user-1; fc_site_preview=prev-1');
        expect(seen['x-forwarded-host']).toBe('shop.example');
        expect(seen['x-forwarded-proto']).toBe('https');
        expect(seen.authorization).toBeUndefined();
      });

      it('presents the operator session as a Bearer only when asked to', async () => {
        const visitor = new ContractVisitor({ fc_token: 'operator-1' }, {});
        const { calls } = await open(() => ({ status: 200, body: {} }), visitor);
        await ServerApi.serverFetchResponseOutcome('/system/resolve?preview=1', undefined, { forwardOperatorSession: true });
        await ServerApi.serverFetchResponseOutcome('/system/resolve');
        expect(calls[0].headers.authorization).toBe('Bearer operator-1');
        expect(calls[1].headers.authorization).toBeUndefined();
      });

      it('carries a POST method, headers and body to the api', async () => {
        const { calls } = await open(() => ({ status: 200, body: { ok: true } }));
        const outcome = await ServerApi.serverFetchResponseOutcome('/system/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a: 1 }) });
        expect(outcome.value?.status).toBe(200);
        expect([calls[0].method, calls[0].headers['content-type'], calls[0].body]).toEqual(['POST', 'application/json', '{"a":1}']);
      });

      it('gives up on a call that outlives the server fetch timeout and reports it unreachable', async () => {
        await open(() => ({ status: 200, body: {}, delayMs: 400 }));
        const writable = ServerApiConfig as unknown as { SERVER_FETCH_TIMEOUT_MS: number };
        const original = writable.SERVER_FETCH_TIMEOUT_MS;
        writable.SERVER_FETCH_TIMEOUT_MS = 40;
        try {
          const outcome = await ServerApi.serverFetchResponseOutcome('/system/slow');
          expect(outcome.isUnreachable).toBe(true);
        } finally {
          writable.SERVER_FETCH_TIMEOUT_MS = original;
        }
      });
    });
  }
}
