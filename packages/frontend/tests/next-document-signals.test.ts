import { describe, expect, it } from 'vitest';
import { DocumentNotFound, DocumentRedirect } from '@fromcode119/document-plan';
import { NextDocumentSignals } from '@/lib/next-document-signals';

/** The digests are what Next's own `redirect()` / `permanentRedirect()` / `notFound()` throw — the real signals, not mocks. */
async function digestOf(work: () => Promise<unknown>): Promise<string> {
  try { await work(); } catch (error) { return String((error as { digest?: string }).digest || ''); }
  return '';
}

describe('NextDocumentSignals', () => {
  it('turns a temporary DocumentRedirect into Next redirect (307)', async () => {
    const digest = await digestOf(() => NextDocumentSignals.translate(async () => { throw new DocumentRedirect('/login?next=%2Faccount', false); }));
    expect(digest).toMatch(/^NEXT_REDIRECT;(replace|push);\/login\?next=%2Faccount;307;?/);
  });

  it('turns a permanent DocumentRedirect into Next permanentRedirect (308)', async () => {
    const digest = await digestOf(() => NextDocumentSignals.translate(async () => { throw new DocumentRedirect('/shop', true); }));
    expect(digest).toMatch(/^NEXT_REDIRECT;(replace|push);\/shop;308;?/);
  });

  it('turns DocumentNotFound into Next notFound', async () => {
    const digest = await digestOf(() => NextDocumentSignals.translate(async () => { throw new DocumentNotFound(); }));
    expect(digest).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it('passes a value and any other error through untouched', async () => {
    expect(await NextDocumentSignals.translate(async () => 'ok')).toBe('ok');
    await expect(NextDocumentSignals.translate(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
  });
});
