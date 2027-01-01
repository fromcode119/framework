import { Enum } from '@fromcode119/react-class-components/lang';

/** What a comparison says. */
export class FeatureComparisonVerdict extends Enum {
  /** Not enough people yet; until then a difference may be chance and none is named. */
  static readonly WAITING = new FeatureComparisonVerdict('waiting');
  static readonly WITH = new FeatureComparisonVerdict('with');
  static readonly WITHOUT = new FeatureComparisonVerdict('without');
  /** Enough people, and no difference that chance would not explain. */
  static readonly NEITHER = new FeatureComparisonVerdict('neither');

  private constructor(value: string) {
    super(value);
  }
}
