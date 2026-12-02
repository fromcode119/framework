import type { ChangeEvent, ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Alert } from '@/components/ui/view/alert.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Input } from '@/components/ui/view/input.client';
import { CircleAdminRecord } from '@/lib/tenants/circle-admin-record';
import { CirclesClient } from '@/lib/tenants/circles-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The circle's administrators, inside its drawer. Adding and removing take effect at once, on every
 * site of the circle — they are not part of the drawer's Save.
 */
export class CircleAdmins extends PureReactor {
  @prop declare circleId: string;

  @state private admins: CircleAdminRecord[] = [];
  @state private email = '';
  @state private busy = false;
  @state private error = '';

  componentDidMount(): void {
    void this.run(() => CirclesClient.admins(this.circleId));
  }

  private async run(change: () => Promise<CircleAdminRecord[]>): Promise<boolean> {
    this.busy = true;
    this.error = '';
    try {
      this.admins = await change();
      return true;
    } catch (error: any) {
      this.error = String(error?.message || AdminI18n.t('circles.adminsNotChanged'));
      return false;
    } finally {
      this.busy = false;
    }
  }

  @bound private onEmail(event: ChangeEvent<HTMLInputElement>): void {
    this.email = event.target.value;
  }

  @bound private async add(): Promise<void> {
    const email = this.email.trim();
    if (email && await this.run(() => CirclesClient.addAdmin(this.circleId, email))) this.email = '';
  }

  private remove(userId: string): void {
    void this.run(() => CirclesClient.removeAdmin(this.circleId, userId));
  }

  render(): ReactNode {
    return (
      <fieldset className="fc-circles__sites">
        <legend className="fc-circles__legend">{AdminI18n.t('circles.admins')}</legend>
        <p className="fc-circles__note">{AdminI18n.t('circles.adminsExplained')}</p>
        {this.admins.map((admin) => (
          <div key={admin.userId} className="fc-circles__admin">
            <span className="fc-circles__email">{admin.email}</span>
            <Button type="button" variant={ButtonVariant.GHOST} disabled={this.busy} onClick={() => this.remove(admin.userId)} icon={<FrameworkIcons.Trash size={13} />}>
              {AdminI18n.t('circles.removeAdmin')}
            </Button>
          </div>
        ))}
        <div className="fc-circles__admin">
          <Input label={AdminI18n.t('circles.adminEmail')} type="email" value={this.email} onChange={this.onEmail} />
          <Button type="button" variant={ButtonVariant.OUTLINE} isLoading={this.busy} onClick={this.add}>{AdminI18n.t('circles.addAdmin')}</Button>
        </div>
        {this.error ? <Alert tone="danger">{this.error}</Alert> : null}
      </fieldset>
    );
  }
}
