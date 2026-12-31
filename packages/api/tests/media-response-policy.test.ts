import { describe, expect, it } from 'vitest';
import { MediaResponsePolicy } from '@api/controllers/media-response-policy';

describe('MediaResponsePolicy', () => {
  function headersFor(mimeType: string, name?: string): Record<string, string> {
    const headers: Record<string, string> = {};
    MediaResponsePolicy.apply({ setHeader: (key: string, value: string) => { headers[key.toLowerCase()] = value; } } as any, mimeType, name);
    return headers;
  }

  it('offers a file under its own name, whatever letters it is written in', () => {
    const value = headersFor('application/pdf', "Корица (1)'s.pdf")['content-disposition'];
    expect(value.startsWith("inline; filename*=UTF-8''")).toBe(true);
    const encoded = value.slice("inline; filename*=UTF-8''".length);
    expect(encoded).not.toMatch(/['()*\s"]/);
    expect(decodeURIComponent(encoded)).toBe("Корица (1)'s.pdf");
  });

  it('never opens a page or a drawing in place, and sandboxes what it opens', () => {
    for (const type of ['text/html', 'image/svg+xml', 'TEXT/HTML; charset=utf-8', '']) {
      const headers = headersFor(type, 'a');
      expect(headers['content-disposition']).toBe("attachment; filename*=UTF-8''a");
      expect(headers['content-security-policy']).toContain('sandbox');
      expect(headers['x-content-type-options']).toBe('nosniff');
    }
  });
});
