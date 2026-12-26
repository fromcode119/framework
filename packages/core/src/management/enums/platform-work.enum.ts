import { Enum } from '@fromcode119/react-class-components/lang';

/** What the api itself is installing right now. */
export class PlatformWork extends Enum {
  static readonly PLUGINS = new PlatformWork('plugins');
  /** The platform's own files, on an installation that replaces them in place. */
  static readonly PLATFORM = new PlatformWork('platform');

  private constructor(value: string) {
    super(value);
  }
}
