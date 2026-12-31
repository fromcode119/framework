import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { MediaImageOptimizer } from '@media/media-image-optimizer';
import { MediaManager } from '@media/media-manager';

describe('a picture kept private', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-private-'));
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  const picture = () => sharp({ create: { width: 2000, height: 3000, channels: 3, background: '#a080c0', noise: { type: 'gaussian', mean: 128, sigma: 30 } } })
    .withExif({ IFD0: { Make: 'Camera' } }).jpeg({ quality: 100 }).toBuffer();

  it('keeps its pixels and loses the camera data', async () => {
    const kept = await MediaImageOptimizer.optimizeBuffer(await picture(), 'cover.jpg', MediaImageOptimizer.ORIGINAL_OPTIONS);
    expect([kept.width, kept.height]).toEqual([2000, 3000]);
    expect((await sharp(kept.buffer).metadata()).exif).toBeUndefined();
  });

  it('is shrunk only when it is public', async () => {
    const file = await picture();
    const seen: Record<string, number | undefined> = {};
    for (const space of ['public', 'private']) {
      const driver = { provider: 'test', save: async () => 'cover.jpg', getUrl: () => '/cover.jpg' };
      const manager = Object.create(MediaManager.prototype);
      Object.defineProperties(manager, { driver: { value: driver }, driverFor: { value: () => driver } });
      seen[space] = (await manager.upload(file, 'cover.jpg', { space })).height;
    }
    expect(seen).toEqual({ public: 1600, private: 3000 });
  });
});
