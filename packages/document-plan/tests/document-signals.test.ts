import { describe, expect, it } from 'vitest';
import { DocumentNotFound, DocumentRedirect } from '../src';

describe('document signals', () => {
  it('a redirect carries where to go and whether it is permanent, and is an Error subclass a host can tell apart', () => {
    const signal = new DocumentRedirect('/shop', true);
    expect(signal).toBeInstanceOf(DocumentRedirect);
    expect(signal).toBeInstanceOf(Error);
    expect(signal).not.toBeInstanceOf(DocumentNotFound);
    expect([signal.location, signal.permanent]).toEqual(['/shop', true]);
  });

  it('a not-found is told apart from a redirect', () => {
    const signal = new DocumentNotFound();
    expect(signal).toBeInstanceOf(DocumentNotFound);
    expect(signal).not.toBeInstanceOf(DocumentRedirect);
  });
});
