import fs from 'fs';
import os from 'os';
import path from 'path';
import { crc32 } from 'zlib';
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

  it('loses a note written inside a jpeg or a png', async () => {
    const note = Buffer.from('taken at home');
    const base = sharp({ create: { width: 60, height: 40, channels: 3, background: '#a080c0' } });
    const jpeg = await base.clone().jpeg({ quality: 40 }).toBuffer();
    const size = Buffer.alloc(2);
    size.writeUInt16BE(note.length + 2);
    const jpegNoted = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xfe]), size, note, jpeg.subarray(2)]);
    const png = await base.clone().png({ palette: true }).toBuffer();
    const body = Buffer.concat([Buffer.from('tEXtComment\0'), note]);
    const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(body.length - 4);
    crc.writeUInt32BE(crc32(body));
    const pngNoted = Buffer.concat([png.subarray(0, 33), length, body, crc, png.subarray(33)]);
    for (const [name, file] of [['a.jpg', jpegNoted], ['a.png', pngNoted]] as const) {
      expect(file.includes(note)).toBe(true);
      const kept = await MediaImageOptimizer.optimizeBuffer(file, name, MediaImageOptimizer.ORIGINAL_OPTIONS);
      expect(kept.buffer.includes(note)).toBe(false);
      expect([kept.width, kept.height]).toEqual([60, 40]);
    }
  });

  it('keeps every colour of a png, and a png of few colours stays one', async () => {
    const full = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#a080c0', noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).png().toBuffer();
    const few = await sharp(full).png({ palette: true, colours: 16 }).toBuffer();
    const reduced = async (file: Buffer) => (await sharp((await MediaImageOptimizer.optimizeBuffer(file, 'a.png', MediaImageOptimizer.ORIGINAL_OPTIONS)).buffer).metadata()).isPalette;
    expect([await reduced(full), await reduced(few)]).toEqual([false, true]);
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
