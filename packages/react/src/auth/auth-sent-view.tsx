import { ReactNode } from 'react';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { IAuthSentViewProps } from '@react/auth/interfaces/auth-sent-view-props.interface';

/**
 * "Check your inbox", after a message went to an address the visitor typed: it names the address, sends the
 * message again and lets a mistyped address be changed. Whether the address has an account is never said.
 */
export class AuthSentView extends AuthFormBase<IAuthSentViewProps> {
  render(): ReactNode {
    const { view, title, body, email, busy, notice, error, onAgain, onChange, backLabel, onBack } = this.props;
    const [before, after = ''] = body.split('{{email}}');
    return (
      <div className="fc-auth__card" data-auth-view={view.value}>
        <h1 className="fc-auth__title">{title}</h1>
        <p className="fc-auth__subtitle">{before}<b className="fc-auth__address">{email}</b>{after}</p>
        {error ? <div className="fc-auth__error" role="alert">{error}</div> : null}
        {notice ? <div className="fc-auth__notice" role="status">{notice}</div> : null}
        <p className="fc-auth__switch fc-auth__again">
          {this.tr('auth.sent.nothing', 'Nothing there? Look in spam, or')}{' '}
          <button type="button" className="fc-auth__link" disabled={busy} onClick={onAgain}>{busy ? this.tr('auth.verify.resending', 'Sending…') : this.tr('auth.sent.again', 'send it again')}</button>
          {'. '}
          {onChange ? <button type="button" className="fc-auth__link" onClick={onChange}>{this.tr('auth.sent.change', 'Change the address')}</button> : null}
        </p>
        <p className="fc-auth__switch"><a href={this.loginHref} className="fc-auth__link" onClick={onBack}>{backLabel}</a></p>
      </div>
    );
  }
}
