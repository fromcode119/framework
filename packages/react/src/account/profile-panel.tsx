import { state } from '@fromcode119/react-class-components';
import { IAccountProfilePanelState } from '@react/account/interfaces/account-profile-panel-state.interface';
import { ReactNode } from 'react';
import { RouteConstants } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountPageRecords } from '@react/account/account-page-records';
import { AccountClass } from '@react/account/account-class';
import { DateField } from '@react/controls/date-field';
import { PhoneInput } from '@react/controls/phone-input';

export class AccountProfilePanel extends PluginComponent {
  @state loading: boolean = !AccountPageRecords.session();
  @state saving: boolean = false;
  @state saved: boolean = false;
  @state error: string = '';
  @state person: Record<string, any> | null = AccountPageRecords.session()?.person ?? null;
  /** The birth date is typed but is no real date: it is said beside the field, and nothing is saved until it is one. */
  @state birthDateInvalid: boolean = false;
  @state birthDateError: boolean = false;
  static readonly accountSection = { key: 'profile', labelKey: 'account.section.profile', priority: 55, group: 'profile', descriptionKey: 'account.description.profile' };

  private mounted = false;
  
  private get client(): any {
    return AccountAuthClient.of(this.api);
  }

  componentDidMount(): void {
    this.mounted = true;
    if (this.loading) void this.load();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async load(): Promise<void> {
    try {
      const res = await this.client.get(RouteConstants.SEGMENTS.ME_PERSON, { silent: true });
      const person = res?.person ?? res?.data?.person ?? null;
      if (this.mounted) this.setState({ person: person || {}, loading: false });
    } catch (error: any) {
      if (this.mounted) this.setState({ error: String(error?.message || error), loading: false });
    }
  }

  private setField(key: string, value: string): void {
    this.setState({ person: { ...(this.person || {}), [key]: value }, saved: false });
  }

  private async save(): Promise<void> {
    const p = this.person || {};
    if (this.birthDateInvalid) {
      this.setState({ birthDateError: true, saved: false });
      return;
    }
    this.setState({ saving: true, saved: false, error: '' });
    try {
      const res = await this.client.patch(RouteConstants.SEGMENTS.ME_PERSON, {
        firstName: p.firstName ?? '',
        lastName: p.lastName ?? '',
        birthDate: p.birthDate ?? '',
        phone: p.phone ?? '',
      });
      const person = res?.person ?? res?.data?.person ?? p;
      if (this.mounted) this.setState({ person, saving: false, saved: true });
    } catch (error: any) {
      if (this.mounted) this.setState({ error: String(error?.message || error), saving: false });
    }
  }

  private setBirthDate(value: string | null): void {
    this.setState({ birthDateInvalid: value === null, birthDateError: false, saved: false });
    if (value !== null) this.setField('birthDate', value);
  }

  private renderField(key: string, type: string, autoComplete: string): ReactNode {
    const p = this.person || {};
    return (
      <label className={AccountClass.of('field')} key={key}>
        {this.t(`account.profile.${key}`)}
        <input
          className={AccountClass.of('input')}
          type={type}
          autoComplete={autoComplete}
          value={String(p[key] ?? '')}
          onChange={(e) => this.setField(key, e.target.value)}
        />
      </label>
    );
  }

  /** The sign-in address: shown so the person can see which one the account uses. There is no way to change it here. */
  private renderEmail(): ReactNode {
    const email = String(this.person?.email ?? '').trim();
    if (!email) return null;
    return (
      <div className={AccountClass.of('field')} key="email">
        <span>{this.t('account.profile.email')}</span>
        <span className={AccountClass.of('value')}>
          <b>{email}</b>
          <small>{this.t('account.profile.emailNote')}</small>
        </span>
      </div>
    );
  }

  render(): ReactNode {
    const { loading, saving, saved, error } = this;
    if (loading) return <div className={AccountClass.of('card')}>{this.t('account.profile.loading')}</div>;
    return (
      <div className={AccountClass.of('card')}>
        <h2 className={AccountClass.of('h2')}>{this.t('account.profile.heading')}</h2>
        <div className={AccountClass.of('fields')}>
          {this.renderEmail()}
          {this.renderField('firstName', 'text', 'given-name')}
          {this.renderField('lastName', 'text', 'family-name')}
          <DateField
            autoComplete="bday"
            label={this.t('account.profile.birthDate')}
            value={String(this.person?.birthDate ?? '')}
            error={this.birthDateError ? this.t('account.profile.birthDateInvalid') : ''}
            onChange={(value: string | null) => this.setBirthDate(value)}
          />
          <div className={AccountClass.of('field')}>
            <label htmlFor="fc-account-phone">{this.t('account.profile.phone')}</label>
            <PhoneInput id="fc-account-phone" value={String(this.person?.phone ?? '')} inputClass={AccountClass.of('input')} onChange={(value: string) => this.setField('phone', value)} />
          </div>
        </div>
        {error ? <p className={AccountClass.of('error')}>{error}</p> : null}
        <div className={AccountClass.of('actions')}>
          <button className={AccountClass.of('btn')} onClick={() => void this.save()} disabled={saving}>
            {saving ? this.t('account.profile.saving') : this.t('account.profile.save')}
          </button>
          {saved ? <span className={AccountClass.of('success')}>✓ {this.t('account.profile.saved')}</span> : null}
        </div>
      </div>
    );
  }
}
