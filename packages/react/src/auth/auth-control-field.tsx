import { ReactNode } from 'react';
import { Reactor, prop } from '@fromcode119/react-class-components';

/** The name of a sign-in form's field above its control, with "optional" at the end of the line where the site only offers the field. */
export class AuthControlField extends Reactor {
  @prop declare id: string;
  @prop declare label: string;
  @prop declare optional: string;
  @prop declare children: ReactNode;

  render(): ReactNode {
    return (
      <div className="fc-auth__field">
        <label className="fc-auth__label fc-auth__label--ends" htmlFor={this.id}>
          <span>{this.label}</span>{' '}
          {this.optional ? <small className="fc-auth__optional">{this.optional}</small> : null}
        </label>
        {this.children}
      </div>
    );
  }
}
