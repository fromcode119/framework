import path from 'path';
import sharpModule from 'sharp';
import { IMediaImageOptimizationOptions } from '@media/interfaces/media-image-optimization-options.interface';
import { IMediaImageOptimizationResult } from '@media/interfaces/media-image-optimization-result.interface';
import { IMediaWebPConversionOptions } from '@media/interfaces/media-web-p-conversion-options.interface';
import { IMediaWebPConversionResult } from '@media/interfaces/media-web-p-conversion-result.interface';

export class MediaImageOptimizer {
  /**
   * sharp is a native image library, loaded the first time an image is actually processed. This class
   * is re-exported by `@fromcode119/sdk/server`, which every plugin process imports, and a top-level
   * import put sharp and its dependencies into every one of them whether it touched an image or not.
   */
  private static get sharp(): typeof sharpModule {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('sharp');
  }

  private static readonly IMAGE_MIME_BY_EXT: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };

  private static readonly DEFAULT_OPTIONS: Required<IMediaImageOptimizationOptions> = {
    maxWidth: 1600,
    maxHeight: 1600,
    withoutEnlargement: true,
    jpegQuality: 82,
    pngCompressionLevel: 9,
    webpQuality: 82,
  };

  /**
   * For a file kept in a private space: it is the original somebody works from (a cover for print), not
   * a picture a page loads, so it keeps its pixels. It is still written anew, which drops the camera's
   * own data (place, device) as for every other picture.
   */
  static readonly ORIGINAL_OPTIONS: IMediaImageOptimizationOptions = {
    maxWidth: 10000,
    maxHeight: 10000,
    jpegQuality: 95,
    webpQuality: 95,
  };

  static supports(filename: string): boolean {
    return Boolean(this.resolveSupportedExtension(filename));
  }

  static async optimizeBuffer(
    file: Buffer,
    filename: string,
    options: IMediaImageOptimizationOptions = {},
  ): Promise<IMediaImageOptimizationResult> {
    const ext = this.resolveSupportedExtension(filename);
    const mimeType = this.resolveMimeType(filename);
    if (!ext) {
      return {
        buffer: file,
        mimeType,
        optimized: false,
      };
    }

    const settings = { ...this.DEFAULT_OPTIONS, ...(options || {}) };
    const originalMetadata = await MediaImageOptimizer.sharp(file, { animated: false }).metadata();
    const pipeline = MediaImageOptimizer.sharp(file, { animated: false }).rotate();
    pipeline.resize(settings.maxWidth, settings.maxHeight, {
      fit: 'inside',
      withoutEnlargement: settings.withoutEnlargement,
    });

    if (ext === '.jpg' || ext === '.jpeg') {
      pipeline.jpeg({
        quality: settings.jpegQuality,
        mozjpeg: true,
        progressive: true,
      });
    } else if (ext === '.png') {
      pipeline.png({
        compressionLevel: settings.pngCompressionLevel,
        adaptiveFiltering: true,
        // A picture of few colours stays one; written in full colour it would grow several times.
        palette: Boolean(originalMetadata.paletteBitDepth),
        effort: 8,
      });
    } else if (ext === '.webp') {
      pipeline.webp({
        quality: settings.webpQuality,
        effort: 6,
      });
    }

    const optimized = await pipeline.toBuffer({ resolveWithObject: true });
    // Always the picture written anew, never the bytes as sent, even when those are the smaller ones: they
    // can carry the place, the device or a note in any of a format's own corners.
    return {
      buffer: optimized.data,
      width: optimized.info.width,
      height: optimized.info.height,
      mimeType,
      optimized: true,
    };
  }

  static async convertToWebP(
    file: Buffer,
    options: IMediaWebPConversionOptions = {},
  ): Promise<IMediaWebPConversionResult> {
    const maxWidth = options.maxWidth ?? 1600;
    const maxHeight = options.maxHeight ?? 1600;
    const quality = options.quality ?? 74;

    const pipeline = MediaImageOptimizer.sharp(file, { animated: false })
      .rotate()
      .resize(maxWidth, maxHeight, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 6 });

    const result = await pipeline.toBuffer({ resolveWithObject: true });

    return {
      buffer: result.data,
      width: result.info.width,
      height: result.info.height,
      mimeType: 'image/webp',
      originalSize: file.length,
      convertedSize: result.data.length,
    };
  }

  private static resolveSupportedExtension(filename: string): string {
    const ext = path.extname(String(filename || '')).toLowerCase();
    return this.IMAGE_MIME_BY_EXT[ext] ? ext : '';
  }

  private static resolveMimeType(filename: string): string {
    const ext = path.extname(String(filename || '')).toLowerCase();
    return this.IMAGE_MIME_BY_EXT[ext] || 'application/octet-stream';
  }
}
