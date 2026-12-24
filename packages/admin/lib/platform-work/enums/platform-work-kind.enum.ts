import { Enum } from '@fromcode119/react-class-components';

/** What a piece of the platform's work in progress is. */
export class PlatformWorkKind extends Enum {
  /** Every available plugin update, as one batch. */
  static readonly UPDATE_ALL = new PlatformWorkKind('update-all');
  /** One plugin being installed or updated. */
  static readonly PLUGIN = new PlatformWorkKind('plugin');
  /** The platform itself moving to a newer version. */
  static readonly PLATFORM = new PlatformWorkKind('platform');

  private constructor(value: string) {
    super(value);
  }

  /** A stored value back to its member; undefined for one this console does not know. */
  static resolve(value: unknown): PlatformWorkKind | undefined {
    if (value instanceof PlatformWorkKind) return value;
    return PlatformWorkKind.fromValue(String(value ?? '')) as PlatformWorkKind | undefined;
  }
}
