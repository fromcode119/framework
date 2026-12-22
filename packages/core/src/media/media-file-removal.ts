import { MediaVisibility } from '@core/enums/media-visibility.enum';
import { SharedMediaFile } from '@core/media/shared-media-file';

/**
 * Removes a media row's bytes from the space they live in — the original and its webp variant.
 *
 * The space is the row's visibility. Removing without it asked the PUBLIC driver for a private file,
 * which threw ENOENT: the admin's delete answered 500 and left both the private file and its row in
 * place. One helper so the admin route and `context.media.remove` cannot disagree on where a file is.
 *
 * A file already gone is not an error — the caller is deleting it, and the row must still go. One not in
 * the site's own directory may still sit in the shared one (SharedMediaFile).
 */
export class MediaFileRemoval {
  static async removeBytes(
    storage: { remove(filepath: string, space?: string): Promise<void> },
    row: { path?: unknown; optimizedPath?: unknown; visibility?: unknown },
    db: unknown,
  ): Promise<void> {
    const space = MediaVisibility.resolve(row.visibility).value;
    const original = String(row.path ?? '');
    if (original) await MediaFileRemoval.remove(storage, original, space, db);
    // The webp variant is always written to the public space (private files never get one).
    const variant = String(row.optimizedPath ?? '');
    if (variant) await MediaFileRemoval.remove(storage, variant, MediaVisibility.PUBLIC.value, db);
  }

  /** One stored file, wherever the site's copy of it sits. */
  static async remove(storage: { remove(filepath: string, space?: string): Promise<void>; removeShared?(filepath: string, space?: string): Promise<void> }, filepath: string, space: string, db: unknown): Promise<void> {
    try {
      await storage.remove(filepath, space);
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error;
      // Only public files were ever written to the shared directory; private ones have their own store.
      if (space === MediaVisibility.PUBLIC.value) await SharedMediaFile.release(db, storage, filepath, space);
    }
  }
}
