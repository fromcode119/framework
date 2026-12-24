import { Enum } from '@fromcode119/react-class-components';

/** Where a proposed change stands: waiting for the person, or what they decided. */
export class AssistantChangeState extends Enum {
  static readonly WAITING = new AssistantChangeState('waiting');
  static readonly SAVED = new AssistantChangeState('saved');
  static readonly REFUSED = new AssistantChangeState('refused');
  static readonly RESTORED = new AssistantChangeState('restored');

  private constructor(value: string) {
    super(value);
  }
}
