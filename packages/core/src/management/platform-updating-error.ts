/** A plugin install refused because the platform is being updated: the update replaces the process doing it. */
export class PlatformUpdatingError extends Error {
  readonly statusCode = 409;
  readonly code = 'platform_updating';
  /** How the console words it: `plugins.installProgress.<messageKey>`. */
  readonly messageKey = 'platformUpdating';

  constructor() {
    super('The platform is being updated. Install this once the update has finished.');
    this.name = 'PlatformUpdatingError';
  }
}
