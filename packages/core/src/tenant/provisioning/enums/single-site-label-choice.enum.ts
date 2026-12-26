import { Enum } from '@fromcode119/react-class-components/lang';

/** What the operator decided about records a plugin filed under its own word for "the only site". */
export class SingleSiteLabelChoice extends Enum {
  /** Give them the new site's id, which is what the plugin asks for once sites are on. */
  static readonly RENAME = new SingleSiteLabelChoice('rename');
  /** Leave them: the plugin finds them by itself. */
  static readonly KEEP = new SingleSiteLabelChoice('keep');

  private constructor(value: string) {
    super(value);
  }

  /** The choice a request names, or null when it names none: nothing is decided for the operator. */
  static find(value: unknown): SingleSiteLabelChoice | null {
    if (value instanceof SingleSiteLabelChoice) return value;
    return (SingleSiteLabelChoice.fromValue(String(value ?? '').trim().toLowerCase()) as SingleSiteLabelChoice | undefined) ?? null;
  }
}
