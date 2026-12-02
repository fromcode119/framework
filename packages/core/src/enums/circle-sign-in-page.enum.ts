import { Enum } from '@fromcode119/react-class-components/lang';

/** Which page people sign in on in a circle. Compare against `.value`: the column holds a string. */
export class CircleSignInPage extends Enum {
  /** Each site signs people in on its own page. */
  static readonly OWN = new CircleSignInPage('own');
  /** Every site sends people to the sign-in page of the circle's sign-in site. */
  static readonly COMMON = new CircleSignInPage('common');

  /** The member a stored or submitted value names, or null. */
  static find(value: unknown): CircleSignInPage | null {
    return (CircleSignInPage.fromValue(String(value ?? '').trim().toLowerCase()) as CircleSignInPage | undefined) ?? null;
  }
}
