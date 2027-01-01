import { Enum } from '@fromcode119/react-class-components/lang';

/** What a feature is part of. */
export class FeatureOwnerKind extends Enum {
  static readonly PLUGIN = new FeatureOwnerKind('plugin');
  static readonly THEME = new FeatureOwnerKind('theme');
  static readonly PLATFORM = new FeatureOwnerKind('platform');

  private constructor(value: string) {
    super(value);
  }
}
