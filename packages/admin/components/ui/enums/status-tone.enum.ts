import { Enum } from '@fromcode119/react-class-components';

/** What a {@link StatusCard} says before it is read: all right, news, needs a look, or broken. */
export class StatusTone extends Enum {
  static readonly SUCCESS = new StatusTone('success');
  static readonly INFO = new StatusTone('info');
  static readonly WARNING = new StatusTone('warning');
  static readonly DANGER = new StatusTone('danger');

  private constructor(value: string) {
    super(value);
  }

  /** A plugin bundle passes a plain string and is never type-checked against the framework; unknown reads as news. */
  static resolve(value: unknown): StatusTone {
    if (value instanceof StatusTone) return value;
    return (StatusTone.fromValue(String(value ?? '').trim().toLowerCase()) as StatusTone | undefined) ?? StatusTone.INFO;
  }
}
