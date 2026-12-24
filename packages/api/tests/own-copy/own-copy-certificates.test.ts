import { describe, expect, it, vi } from 'vitest';
import { CertificateSource } from '@fromcode119/core';
import { OwnCopyCertificates } from '@api/services/own-copy/own-copy-certificates';

describe('OwnCopyCertificates', () => {
  const world = (rows: Record<string, string>) => {
    const setSource = vi.fn(async () => null);
    const db = {
      findOne: async (_table: string, { key }: { key: string }) => (key in rows ? { value: rows[key] } : null),
      insert: async (_table: string, row: { key: string; value: string }) => { rows[row.key] = row.value; },
      update: async (_table: string, { key }: { key: string }, patch: { value: string }) => { rows[key] = patch.value; },
    };
    return { rows, setSource, start: () => new OwnCopyCertificates(db, { setSource }).start(['shop.test', 'www.shop.test'], 'shop') };
  };

  it('writes down the address the server was set up at and asks for both names', async () => {
    const own = world({ admin_url: 'http://203.0.113.7', certificate_acme_directory: '' });
    expect(await own.start()).toBe(true);
    expect(own.rows.certificate_platform_addresses).toBe('203.0.113.7');
    expect(own.rows.certificate_acme_directory).toContain('letsencrypt.org');
    expect(own.setSource.mock.calls).toEqual([['shop.test', CertificateSource.AUTOMATIC, { tenantId: 'shop' }], ['www.shop.test', CertificateSource.AUTOMATIC, { tenantId: 'shop' }]]);
  });

  it('keeps what the owner already chose', async () => {
    const own = world({ admin_url: 'http://203.0.113.7', certificate_platform_addresses: '198.51.100.4', certificate_acme_directory: 'https://ca.test/dir' });
    await own.start();
    expect(own.rows).toMatchObject({ certificate_platform_addresses: '198.51.100.4', certificate_acme_directory: 'https://ca.test/dir' });
  });

  it('asks for nothing when the server was set up at a name', async () => {
    const own = world({ admin_url: 'https://panel.test' });
    expect(await own.start()).toBe(false);
    expect(own.setSource).not.toHaveBeenCalled();
  });
});
