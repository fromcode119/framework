import { Enum } from '@fromcode119/react-class-components/lang';

/** How far the package of a workspace's own copy is. */
export class OwnCopyStatus extends Enum {
  /** Nobody has asked for one. */
  static readonly NONE = new OwnCopyStatus('none');
  static readonly PREPARING = new OwnCopyStatus('preparing');
  static readonly READY = new OwnCopyStatus('ready');
  static readonly FAILED = new OwnCopyStatus('failed');

  private constructor(value: string) {
    super(value);
  }

  static resolve(value: unknown): OwnCopyStatus {
    if (value instanceof OwnCopyStatus) return value;
    return (OwnCopyStatus.fromValue(String(value ?? '')) as OwnCopyStatus | undefined) ?? OwnCopyStatus.NONE;
  }
}
