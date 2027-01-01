import { FeatureComparisonVerdict } from '@core/features/enums/feature-comparison-verdict.enum';
import { IFeatureComparisonTotals } from '@core/features/interfaces/feature-comparison-totals.interface';

/**
 * How many people a comparison needs, settled before it starts, and what it says once it has them.
 *
 * The usual test of two proportions: a difference is named only when chance alone would show one that large less
 * than once in twenty times, and the number of people is such that a real difference of the size looked for is found
 * four times out of five. Looking earlier and stopping at a lucky moment is what makes such a test wrong, so nothing
 * is named before the number is reached.
 */
export class FeatureComparisonMaths {
  /** The sizes of difference that can be looked for, in percent more of the goal. */
  static readonly DIFFERENCES: readonly number[] = [50, 25, 10];
  /** 95% sure, both ways. */
  private static readonly SURE = 1.959964;
  /** 80% likely to find a difference that is there. */
  private static readonly FOUND = 0.841621;

  /** People in both halves together; 0 when it cannot be told because nobody reached the goal yet. */
  static needed(rate: number, difference: number): number {
    if (!(rate > 0) || rate >= 1 || !(difference > 0)) return 0;
    // A goal most people already reach cannot grow past all of them: halfway there is then the most to look for.
    const better = Math.min(rate * (1 + difference / 100), (1 + rate) / 2);
    const middle = (rate + better) / 2;
    const spread = FeatureComparisonMaths.SURE * Math.sqrt(2 * middle * (1 - middle))
      + FeatureComparisonMaths.FOUND * Math.sqrt(rate * (1 - rate) + better * (1 - better));
    return 2 * Math.ceil((spread / (better - rate)) ** 2);
  }

  static verdict(totals: IFeatureComparisonTotals, needed: number): FeatureComparisonVerdict {
    const { with: on, without: off } = totals;
    const people = on.people + off.people;
    if (!(needed > 0) || people < needed || !on.people || !off.people) return FeatureComparisonVerdict.WAITING;
    const all = (on.reached + off.reached) / people;
    const error = Math.sqrt(all * (1 - all) * (1 / on.people + 1 / off.people));
    const distance = error > 0 ? (on.reached / on.people - off.reached / off.people) / error : 0;
    if (Math.abs(distance) < FeatureComparisonMaths.SURE) return FeatureComparisonVerdict.NEITHER;
    return distance > 0 ? FeatureComparisonVerdict.WITH : FeatureComparisonVerdict.WITHOUT;
  }
}
