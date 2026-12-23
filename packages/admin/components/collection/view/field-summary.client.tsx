import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * A field's description under its name, on a screen that lays fields out as settings rows.
 *
 * It is read whole; one that would run past four lines is cut there (`clamp`) and its ⓘ opens the rest in
 * the same place.
 */
export class FieldSummary extends PureReactor {
  declare props: Pick<FieldSummary, 'text' | 'clamp'>;

  @prop declare text: string;
  @prop declare clamp?: boolean;

  render(): ReactNode {
    const summary = AdminClass.of('field-summary');
    return <p className={this.clamp ? `${summary} ${AdminClass.of('field-summary--clamp')}` : summary} title={this.clamp ? this.text : undefined}>{this.text}</p>;
  }
}
