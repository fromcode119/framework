import { Enum } from '@fromcode119/react-class-components/lang';

/** When a site of a circle recognises somebody already signed in on a sibling site. */
export class CircleRecognition extends Enum {
  /** On the first page they open there in a browser session. */
  static readonly IMMEDIATE = new CircleRecognition('immediate');
  /** Only when they open the sign-in or sign-up page. */
  static readonly ON_SIGN_IN = new CircleRecognition('on_sign_in');

  /** The member a stored or submitted value names, or null. */
  static find(value: unknown): CircleRecognition | null {
    return (CircleRecognition.fromValue(String(value ?? '').trim().toLowerCase()) as CircleRecognition | undefined) ?? null;
  }
}
