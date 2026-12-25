import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';

import { Alert } from '@/components/ui/view/alert.client';
import { LoginNoticeTone } from '@/app/login/enums/login-notice-tone.enum';

/** A message above a signed-out form: what went wrong, or that a request was sent. Announced to screen readers. */
export class LoginNotice extends PureReactor {
  declare props: Pick<LoginNotice, 'message' | 'tone'>;

  @prop declare message: string;
  @prop declare tone: LoginNoticeTone;

  render(): ReactNode {
    if (!this.message) return null;
    return <Alert tone={this.tone === LoginNoticeTone.OK ? 'success' : 'danger'} className="fc-login__notice">{this.message}</Alert>;
  }
}
