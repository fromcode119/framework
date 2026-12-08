import { Enum } from '@fromcode119/react-class-components';

/** How a native renderer status sentence reads: its value is the `fc-tone-*` class it is drawn with. */
export class NativeRendererTone extends Enum {
  static readonly SUCCESS = new NativeRendererTone('success');
  static readonly WARNING = new NativeRendererTone('warning');
  static readonly DANGER = new NativeRendererTone('danger');
  static readonly MUTED = new NativeRendererTone('muted');

  private constructor(value: string) {
    super(value);
  }
}
