import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';

/** The one way a row of a repeating field is taken out: the cross among a RepeatRow's tools, before its grip. */
export class RepeatRowRemove extends PureReactor {
  /** What pressing it does, for the tooltip and a screen reader. */
  @prop declare label: string;
  @prop declare onRemove: () => void;
  @prop declare disabled?: boolean;

  render(): ReactNode {
    return (
      <button type="button" className="fc-repeat__tool" disabled={this.disabled} onClick={() => this.onRemove()} title={this.label} aria-label={this.label}>
        <FrameworkIcons.Close size={14} />
      </button>
    );
  }
}
