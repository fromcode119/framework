import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaRelationPreviewResolver } from '@/components/collection/media-relation-preview-resolver';
import { AdminApi } from '@/lib/api';

describe('the file a media field holds', () => {
  afterEach(() => vi.restoreAllMocks());

  const holds = (doc: Record<string, unknown> | null) => vi.spyOn(AdminApi, 'get').mockResolvedValue({ docs: doc ? [doc] : [] } as any);

  it('is seen through the guarded address when it is private', async () => {
    holds({ id: 87, url: '', visibility: 'private', originalName: 'cover.jpg', mimeType: 'image/jpeg' });
    const preview = await MediaRelationPreviewResolver.resolve('87');
    expect(preview?.filename).toBe('cover.jpg');
    expect(preview?.url).toMatch(/\/media\/87\/raw$/);
  });

  it('is nothing when the file is gone, or public with no address', async () => {
    holds(null);
    expect(await MediaRelationPreviewResolver.resolve('87')).toBeNull();
    holds({ id: 88, url: '', visibility: 'public' });
    expect(await MediaRelationPreviewResolver.resolve('88')).toBeNull();
  });
});
