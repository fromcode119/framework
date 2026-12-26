import { state, bound } from '@fromcode119/react-class-components';
import { ChangeEvent, FormEvent, ReactNode } from 'react';
import { RouteConstants, SdkClient, SitePathUtils } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountClass } from '@react/account/account-class';
import { AccountDeletionSite } from '@react/account/account-deletion-site';
import { PasswordInput } from '@react/auth/password-input';

/**
 * Deleting the account, from the account page. Where the account is shared by the sites of a circle the
 * person chooses: this site only (chosen to start with), or everywhere — which first names every site
 * they would lose and asks them to confirm exactly that.
 */
export class AccountDeletionCard extends PluginComponent {
  @state sites: AccountDeletionSite[] = [];
  /** An account that manages sites is removed in the console. */
  @state managedInConsole: boolean = false;
  @state everywhere: boolean = false;
  @state understood: boolean = false;
  @state password: string = '';
  @state busy: boolean = false;
  @state error: string = '';
  @state done: boolean = false;

  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    void this.loadSites();
  }

  componentWillUnmount(): void { this.mounted = false; }

  private get shared(): boolean {
    return this.sites.length > 1;
  }

  private get here(): string {
    return this.sites.find((site) => site.current)?.host ?? '';
  }

  private get ready(): boolean {
    return !this.busy && Boolean(this.password) && (!this.everywhere || this.understood);
  }

  /** An unanswered question leaves the plain choice: deleting from this site, which is always allowed. */
  private async loadSites(): Promise<void> {
    try {
      const result: any = await AccountAuthClient.of(this.api).get(RouteConstants.SEGMENTS.ACCOUNT_DELETE, { silent: true });
      const answer = result?.data ?? result;
      if (this.mounted) this.setState({ sites: AccountDeletionSite.list(answer?.sites), managedInConsole: answer?.managedInConsole === true });
    } catch {
      if (this.mounted) this.sites = [];
    }
  }

  @bound private async submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!this.ready) return;
    this.setState({ busy: true, error: '' });
    try {
      await AccountAuthClient.of(this.api).post(RouteConstants.SEGMENTS.ACCOUNT_DELETE, { password: this.password, everywhere: this.everywhere });
      if (this.mounted) this.setState({ busy: false, done: true, password: '' });
    } catch (error: any) {
      if (this.mounted) this.setState({ busy: false, error: AccountAuthClient.errorMessage(error, this.t('account.deletion.failed')) });
    }
  }

  @bound private onlyHere(): void {
    this.setState({ everywhere: false, understood: false });
  }

  @bound private leave(): void {
    new SdkClient(this.api).getSystemAuthSession().clearSession();
    window.location.assign(SitePathUtils.href('/'));
  }

  private choice(everywhere: boolean, title: string, text: string): ReactNode {
    return (
      <label className={AccountClass.of('choice', this.everywhere === everywhere && 'chosen')}>
        <input type="radio" name="account-deletion" checked={this.everywhere === everywhere} onChange={() => this.setState({ everywhere, understood: false })} />
        <span>
          <strong>{title}</strong>
          {text ? <span className={AccountClass.of('intro')}>{text}</span> : null}
        </span>
      </label>
    );
  }

  private renderChoices(): ReactNode {
    const others = this.sites.filter((site) => !site.current).map((site) => site.host).join(', ');
    return (
      <div className={AccountClass.of('choices')} role="radiogroup">
        {this.choice(false, this.t('account.deletion.onlyHere', { site: this.here }), this.t('account.deletion.onlyHereText', { sites: others }))}
        {this.choice(true, this.t('account.deletion.everywhere'), '')}
      </div>
    );
  }

  private renderLoss(): ReactNode {
    return (
      <div className={AccountClass.of('warning')}>
        <strong>{this.t('account.deletion.loseTitle')}</strong>
        <ul>{this.sites.map((site) => <li key={site.host}>{site.host}</li>)}</ul>
        <p>{this.t('account.deletion.loseText')}</p>
        <p>{this.t('account.deletion.loseInstead', { site: this.here })}</p>
        <label className={AccountClass.of('check')}>
          <input type="checkbox" checked={this.understood} onChange={(event: ChangeEvent<HTMLInputElement>) => this.setState({ understood: event.target.checked })} />
          <span>{this.t('account.deletion.understand')}</span>
        </label>
      </div>
    );
  }

  private renderForm(): ReactNode {
    return (
      <form method="post" className={AccountClass.of('fields')} onSubmit={this.submit}>
        {this.shared ? this.renderChoices() : <p className={AccountClass.of('intro')}>{this.t('account.deletion.text')}</p>}
        {this.everywhere ? this.renderLoss() : null}
        <label className={AccountClass.of('field')}>
          {this.t('account.deletion.password')}
          <PasswordInput
            inputClassName={AccountClass.of('input')}
            block={AccountClass.of('password')}
            autoComplete="current-password"
            value={this.password}
            onChange={(value: string) => this.setState({ password: value })}
            showLabel={this.t('account.security.showPassword')}
            hideLabel={this.t('account.security.hidePassword')}
          />
        </label>
        {this.error ? <p className={AccountClass.of('error')}>{this.error}</p> : null}
        <div className={AccountClass.of('actions')}>
          {this.everywhere ? (
            <button className={AccountClass.of('btn')} type="button" disabled={this.busy} onClick={this.onlyHere}>{this.t('account.deletion.keepOthers')}</button>
          ) : null}
          <button className={AccountClass.of('btn', 'danger')} type="submit" disabled={!this.ready}>{this.submitLabel}</button>
        </div>
      </form>
    );
  }

  private get submitLabel(): string {
    if (this.busy) return this.t('account.deletion.deleting');
    if (this.everywhere) return this.t('account.deletion.deleteEverywhere');
    return this.shared ? this.t('account.deletion.deleteHere', { site: this.here }) : this.t('account.deletion.delete');
  }

  private renderDone(): ReactNode {
    return (
      <>
        <p className={AccountClass.of('success')} role="status">{this.t('account.deletion.done')}</p>
        <button className={AccountClass.of('btn', 'muted')} type="button" onClick={this.leave}>{this.t('account.deletion.home')}</button>
      </>
    );
  }

  private get body(): ReactNode {
    if (this.managedInConsole) return <p className={AccountClass.of('intro')}>{this.t('account.deletion.managed')}</p>;
    return this.done ? this.renderDone() : this.renderForm();
  }

  render(): ReactNode {
    return (
      <div className={AccountClass.of('card')}>
        <h2 className={AccountClass.of('h2')}>{this.t('account.deletion.heading')}</h2>
        {this.body}
      </div>
    );
  }
}
