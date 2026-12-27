import { beforeEach, describe, expect, it, vi } from 'vitest';

const config = { current: { contentRevision: 'r1', site: { id: 1 } } as Record<string, unknown> | null };
vi.mock('../../document-plan/src/resolution/frontend-config-cache', () => ({ FrontendConfigCache: { read: async () => config.current } }));

const { RequestScope, SiteRevisionMemo } = await import('@fromcode119/document-plan');

describe('SiteRevisionMemo', () => {
  beforeEach(() => {
    SiteRevisionMemo.reset();
    config.current = { contentRevision: 'r1', site: { id: 1 } };
  });

  it('serves the next anonymous request from what the previous one fetched', async () => {
    let calls = 0;
    const read = SiteRevisionMemo.memo(async (locale: string) => { calls += 1; return locale; });
    await RequestScope.run(async () => { await read('bg'); }, { shareKey: 'https://a' });
    await RequestScope.run(async () => { await read('bg'); }, { shareKey: 'https://a' });
    expect(calls).toBe(1);
  });

  it('fetches again once the revision or the payload changes', async () => {
    let calls = 0;
    const read = SiteRevisionMemo.memo(async () => { calls += 1; return calls; });
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    config.current = { contentRevision: 'r2', site: { id: 1 } };
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    config.current = { contentRevision: 'r2', site: { id: 1 }, activeTheme: { slug: 'x' } };
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    expect(calls).toBe(3);
  });

  it('drops what a site kept at an older revision, and only that site', async () => {
    let calls = 0;
    const read = SiteRevisionMemo.memo(async (locale: string) => { calls += 1; return locale; });
    await RequestScope.run(async () => { await read('bg'); await read('en'); }, { shareKey: 'https://a' });
    await RequestScope.run(async () => { await read('bg'); }, { shareKey: 'https://b' });
    config.current = { contentRevision: 'r2', site: { id: 1 } };
    await RequestScope.run(async () => { await read('bg'); }, { shareKey: 'https://a' });
    expect((SiteRevisionMemo as unknown as { size: number }).size).toBe(2);
    config.current = { contentRevision: 'r1', site: { id: 1 } };
    calls = 0;
    await RequestScope.run(async () => { await read('bg'); }, { shareKey: 'https://b' });
    expect(calls).toBe(0);
  });

  it('keeps a bounded WEIGHT, not only a count: a few large answers push the oldest out', async () => {
    let calls = 0;
    const dictionary = SiteRevisionMemo.memo(async (locale: string) => { calls += 1; return { locale, words: 'x'.repeat(1024 * 1024) }; });
    await RequestScope.run(async () => { for (let i = 0; i < 40; i++) await dictionary(`l${i}`); }, { shareKey: 'https://a' });
    calls = 0;
    await RequestScope.run(async () => { await dictionary('l39'); await dictionary('l0'); }, { shareKey: 'https://a' });
    expect(calls).toBe(1);
  });

  it('holds an answer several addresses were given once, until the last of them lets it go', async () => {
    const dictionary = SiteRevisionMemo.memo(async () => ({ hello: 'Hello' }), undefined, '', true);
    const at = (origin: string): Promise<{ hello: string }> => RequestScope.run(() => dictionary(), { shareKey: origin });
    const shared = (SiteRevisionMemo as unknown as { shared: { size: number } }).shared;
    for (const origin of ['http://a', 'https://a', 'https://www.a']) { await at(origin); }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await at('https://a')).toBe(await at('http://a'));
    expect(shared.size).toBe(1);
    config.current = { contentRevision: 'r2', site: { id: 1 } };
    await RequestScope.run(async () => { await SiteRevisionMemo.memo(async () => 'x')(); }, { shareKey: 'http://a' });
    expect(shared.size).toBe(1);
    for (const origin of ['https://a', 'https://www.a']) await RequestScope.run(async () => { await SiteRevisionMemo.memo(async () => 'x')(); }, { shareKey: origin });
    expect(shared.size).toBe(0);
  });

  it('never shares with a personal request, another origin, or a payload without a revision', async () => {
    let calls = 0;
    const read = SiteRevisionMemo.memo(async () => { calls += 1; return calls; });
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    await RequestScope.run(async () => { await read(); });
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://b' });
    config.current = { site: { id: 1 } };
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    await RequestScope.run(async () => { await read(); }, { shareKey: 'https://a' });
    expect(calls).toBe(5);
  });

  it('does not keep a failed fetch', async () => {
    let calls = 0;
    const read = SiteRevisionMemo.memo(async () => { calls += 1; if (calls === 1) throw new Error('down'); return calls; });
    await RequestScope.run(async () => { await expect(read()).rejects.toThrow('down'); }, { shareKey: 'https://a' });
    const value = await RequestScope.run(async () => read(), { shareKey: 'https://a' });
    expect(value).toBe(2);
  });

  it('asks again for an answer keep() refuses — a 404 lookup reaches the api every time', async () => {
    let calls = 0;
    const resolve = SiteRevisionMemo.memo(async (slug: string) => { calls += 1; return slug === 'login' ? { doc: { id: 1 } } : null; }, (r) => Boolean(r?.doc));
    for (let i = 0; i < 3; i += 1) {
      await RequestScope.run(async () => { await resolve('login'); await resolve('nope'); }, { shareKey: 'https://a' });
    }
    expect(calls).toBe(1 + 3);
  });

  it('keeps a site-wide answer while another function or another site fills its own bound', async () => {
    let dictionaryCalls = 0;
    const dictionary = SiteRevisionMemo.memo(async () => { dictionaryCalls += 1; return 'words'; });
    const page = SiteRevisionMemo.memo(async (slug: string) => slug);
    await RequestScope.run(async () => { await dictionary(); }, { shareKey: 'https://a' });
    // A crawl: far more distinct pages than one bound, on this site and on another.
    await RequestScope.run(async () => { for (let i = 0; i < 600; i++) await page(`p${i}`); }, { shareKey: 'https://a' });
    await RequestScope.run(async () => { for (let i = 0; i < 600; i++) await page(`p${i}`); }, { shareKey: 'https://b' });
    await RequestScope.run(async () => { await dictionary(); }, { shareKey: 'https://a' });
    expect(dictionaryCalls).toBe(1);
  });

  it('bounds one function on one site to its own most recent entries', async () => {
    let calls = 0;
    const page = SiteRevisionMemo.memo(async (slug: string) => { calls += 1; return slug; });
    await RequestScope.run(async () => { for (let i = 0; i < 300; i++) await page(`p${i}`); }, { shareKey: 'https://a' });
    calls = 0;
    await RequestScope.run(async () => { await page('p299'); await page('p0'); }, { shareKey: 'https://a' });
    expect(calls).toBe(1);
  });

  it('leaves no partition behind for an answer it does not keep, and bounds how many origins it holds', async () => {
    const missing = SiteRevisionMemo.memo(async () => null, () => false);
    const page = SiteRevisionMemo.memo(async (slug: string) => slug);
    for (let i = 0; i < 50; i++) await RequestScope.run(async () => { await missing(); }, { shareKey: `https://forged-${i}` });
    await Promise.resolve();
    expect((SiteRevisionMemo as any).partitions.size).toBe(0);
    for (let i = 0; i < 500; i++) await RequestScope.run(async () => { await page('x'); }, { shareKey: `https://forged-${i}` });
    expect((SiteRevisionMemo as any).partitions.size).toBeLessThanOrEqual(128);
    expect((SiteRevisionMemo as any).size).toBeLessThanOrEqual(128);
    // The bound is on origins: eighteen sites with several memoised functions each are all kept.
    SiteRevisionMemo.reset();
    const other = SiteRevisionMemo.memo(async (slug: string) => `o${slug}`);
    for (let i = 0; i < 40; i++) await RequestScope.run(async () => { await page('x'); await other('x'); }, { shareKey: `https://site-${i}` });
    expect((SiteRevisionMemo as any).partitions.size).toBe(80);
  });

  it('counts an evicted origin once, even when its pending answer is later refused', async () => {
    let refuse!: () => void;
    const slow = SiteRevisionMemo.memo(() => new Promise<null>((resolve) => { refuse = () => resolve(null); }), () => false);
    const page = SiteRevisionMemo.memo(async (slug: string) => slug);
    void RequestScope.run(async () => { await slow(); }, { shareKey: 'https://first' });
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 200; i++) await RequestScope.run(async () => { await page('x'); }, { shareKey: `https://o-${i}` });
    refuse();
    await new Promise((r) => setTimeout(r, 0));
    expect((SiteRevisionMemo as any).size).toBe((SiteRevisionMemo as any).partitions.size);
  });

  it('lets a busy site push out only itself when the total is full, never a quiet one', async () => {
    let quietCalls = 0;
    const quiet = SiteRevisionMemo.memo(async (slug: string) => { quietCalls += 1; return slug; });
    const functions = Array.from({ length: 6 }, () => SiteRevisionMemo.memo(async (slug: string) => slug));
    await RequestScope.run(async () => { await quiet('menu'); await quiet('head'); }, { shareKey: 'https://quiet' });
    // A crawl of far more distinct reads than the total holds, across six functions of one busy site.
    await RequestScope.run(async () => {
      for (const read of functions) for (let i = 0; i < 250; i++) await read(`p${i}`);
    }, { shareKey: 'https://busy' });
    expect((SiteRevisionMemo as any).size).toBeLessThanOrEqual(1024);
    quietCalls = 0;
    await RequestScope.run(async () => { await quiet('menu'); await quiet('head'); }, { shareKey: 'https://quiet' });
    expect(quietCalls).toBe(0);
  });

  it('weighs a site by its bytes too: a heavy site gives up its own dictionaries first', async () => {
    let quietCalls = 0;
    const quiet = SiteRevisionMemo.memo(async () => { quietCalls += 1; return 'small'; });
    const dictionary = SiteRevisionMemo.memo(async (locale: string) => ({ locale, words: 'x'.repeat(1024 * 1024) }));
    await RequestScope.run(async () => { await quiet(); }, { shareKey: 'https://quiet' });
    await RequestScope.run(async () => { for (let i = 0; i < 30; i++) await dictionary(`l${i}`); }, { shareKey: 'https://heavy' });
    quietCalls = 0;
    await RequestScope.run(async () => { await quiet(); }, { shareKey: 'https://quiet' });
    expect(quietCalls).toBe(0);
  });

  it('says in Server-Timing what each read was, and how many entries a bound has pushed out — words and a count only', async () => {
    const labelled = SiteRevisionMemo.memo(async (slug: string) => slug, undefined, 'page');
    const names = async () => RequestScope.run(async () => { await labelled('a'); return SiteRevisionMemo.timingEntries(); }, { shareKey: 'https://a' });
    expect(await names()).toEqual(['memo-miss-page', 'memo-evicted;desc="0"']);
    expect(await names()).toEqual(['memo-hit-page', 'memo-evicted;desc="0"']);
    expect(await RequestScope.run(async () => { await labelled('a'); return SiteRevisionMemo.timingEntries(); })).toEqual(['memo-private-page', 'memo-evicted;desc="0"']);
    for (let i = 0; i < 300; i++) await RequestScope.run(async () => { await labelled(`p${i}`); }, { shareKey: 'https://a' });
    expect(SiteRevisionMemo.timingEntries().pop()).toBe('memo-evicted;desc="45"');
  });
});
