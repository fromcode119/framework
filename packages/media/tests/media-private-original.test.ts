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

  it.each([['private', MediaImageOptimizer.ORIGINAL_OPTIONS], ['public', {}]])('loses the camera data when a %s one would be smaller as sent', async (_space, options) => {
    const small = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#a080c0', noise: { type: 'gaussian', mean: 128, sigma: 30 } } })
      .withExif({ IFD0: { Make: 'Camera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '42/1 41/1 0/1' } }).jpeg({ quality: 40 }).toBuffer();
    expect((await sharp(small).metadata()).exif).toBeDefined();
    const kept = await MediaImageOptimizer.optimizeBuffer(small, 'photo.jpg', options);
    expect((await sharp(kept.buffer).metadata()).exif).toBeUndefined();
    expect([kept.width, kept.height]).toEqual([600, 400]);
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
