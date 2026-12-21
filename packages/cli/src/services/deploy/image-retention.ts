/**
 * Which published images to remove after a successful deploy.
 *
 * Nine releases in one day took a staging disk from 16G to 25G, because nothing ever removed what a
 * release replaced. Keeping the replaced version too was no better: the next update downloads a third
 * version beside those two, and at ~3.5 GB each that filled a 38 GB disk and stopped the database in
 * the middle of an update. So once the new version serves, only it is kept. A rollback while an update
 * is under way still has its images — nothing is removed until the new version has proved itself — and
 * any older version can be pulled again.
 */
export class ImageRetention {
  static readonly REGISTRY_PREFIX = 'ghcr.io/fromcode119/framework-';

  /**
   * Only OUR images are candidates — postgres, redis and traefik are never touched — and never the
   * version now serving. An image a container still runs (an edge on its own version) is refused by
   * Docker itself and stays.
   */
  static prunable(images: string[], deployed: string): string[] {
    return images
      .map((line) => line.trim())
      .filter((line) => line.startsWith(ImageRetention.REGISTRY_PREFIX))
      .filter((line) => line.slice(line.lastIndexOf(':') + 1) !== deployed);
  }
}
