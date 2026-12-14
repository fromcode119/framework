import { describe, expect, it } from 'vitest';
import { FrontendMetadataMenuPolicy } from '@api/services/system/frontend-metadata-menu-policy';

describe('FrontendMetadataMenuPolicy', () => {
  const menu = [{ label: 'Users', path: '/users' }];

  it('gives a visitor on the site host no console navigation', () => {
    expect(FrontendMetadataMenuPolicy.resolve('storefront', menu)).toEqual([]);
  });

  it('keeps the navigation for the console and other operator surfaces', () => {
    expect(FrontendMetadataMenuPolicy.resolve('admin', menu)).toBe(menu);
    expect(FrontendMetadataMenuPolicy.resolve('api-key', menu)).toBe(menu);
    expect(FrontendMetadataMenuPolicy.resolve(undefined, menu)).toBe(menu);
  });
});
