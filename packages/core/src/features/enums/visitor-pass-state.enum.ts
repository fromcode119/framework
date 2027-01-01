import { Enum } from '@fromcode119/react-class-components/lang';

/** What a page is told about its visitor's pass (`VisitorPass`); the pass itself no script can read. */
export class VisitorPassState extends Enum {
  /** Part of the site is shown to a part of its people, and this browser has no pass: give one once its visitor agrees. */
  static readonly WANTED = new VisitorPassState('wanted');
  static readonly HELD = new VisitorPassState('held');
  /** Nothing is shown to a part any more: take the pass back. */
  static readonly UNNEEDED = new VisitorPassState('unneeded');

  private constructor(value: string) {
    super(value);
  }

  static of(value: unknown): VisitorPassState | null {
    return [VisitorPassState.WANTED, VisitorPassState.HELD, VisitorPassState.UNNEEDED].find((state) => state.value === value) ?? null;
  }

  /** Null when there is nothing to do: no pass, and no use for one. */
  static resolve(used: boolean, held: boolean): VisitorPassState | null {
    if (used) return held ? VisitorPassState.HELD : VisitorPassState.WANTED;
    return held ? VisitorPassState.UNNEEDED : null;
  }
}
