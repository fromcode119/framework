import { ReactNode } from 'react';
import { state } from '@fromcode119/react-class-components';
import { SdkClient } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountClass } from '@react/account/account-class';

/**
 * Framework-owned Connected apps section of the AccountShell: the outside apps this person allowed on
 * the site's consent page, what each may reach, and a way to disconnect it. Every account connects
 * with its own rights, so every account needs this place — an administrator also sees everyone's in
 * the console. Disconnecting ends the app's key at once. Registered into `account.panels`.
 */
export class AccountConnectedAppsPanel extends PluginComponent {
  @state loading: boolean = true;
  @state error: string = '';
  @state busyId: string = '';
  @state apps: any[] = [];
  static readonly accountSection = { key: 'connected-apps', labelKey: 'account.section.connectedApps', priority: 66, mergeInto: 'security', descriptionKey: 'account.description.connectedApps' };

  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    void this.load();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private get client(): any {
    return new SdkClient(this.api).getConnectedApps();
  }

  private async load(): Promise<void> {
    try {
      const data = await this.client.get('', { silent: true, noDedupe: true });
      if (this.mounted) this.setState({ apps: Array.isArray(data?.apps) ? data.apps : [], loading: false });
    } catch (error: any) {
      if (this.mounted) this.setState({ error: AccountAuthClient.errorMessage(error, this.t('account.connectedApps.failed')), loading: false });
    }
  }

  private async disconnect(id: string): Promise<void> {
    this.setState({ busyId: id, error: '' });
    try {
      await this.client.delete(`/${encodeURIComponent(id)}`);
      await this.load();
      if (this.mounted) this.setState({ busyId: '' });
    } catch (error: any) {
      if (this.mounted) this.setState({ busyId: '', error: AccountAuthClient.errorMessage(error, this.t('account.connectedApps.failed')) });
    }
  }

  private formatDate(value: unknown): string {
    const date = value ? new Date(String(value)) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(this.locale || undefined, { dateStyle: 'short', timeStyle: 'short' }) : '';
  }

  private renderRow(app: any): ReactNode {
    const id = String(app?.id || '');
    const busy = this.busyId === id;
    const scopes = Array.isArray(app?.scopes) ? app.scopes.map(String).join(', ') : '';
    return (
      <div className={AccountClass.of('row')} key={id}>
        <div className={AccountClass.of('row-main')}>
          <div className={AccountClass.of('row-title')}>{String(app?.name || '')}</div>
          {scopes ? <div className={AccountClass.of('row-meta')}>{this.t('account.connectedApps.access')}: {scopes}</div> : null}
          <div className={AccountClass.of('row-meta')}>{this.t('account.connectedApps.connected')}: {this.formatDate(app?.connectedAt)}</div>
          <div className={AccountClass.of('row-meta')}>{this.t('account.connectedApps.lastUsed')}: {this.formatDate(app?.lastUsedAt) || this.t('account.connectedApps.never')}</div>
        </div>
        <div className={AccountClass.of('row-actions')}>
          <button className={AccountClass.of('btn', 'small')} onClick={() => void this.disconnect(id)} disabled={busy}>
            {busy ? this.t('account.connectedApps.disconnecting') : this.t('account.connectedApps.disconnect')}
          </button>
        </div>
      </div>
    );
  }

  render(): ReactNode {
    if (this.loading) return <div className={AccountClass.of('card')}>{this.t('account.connectedApps.loading')}</div>;
    return (
      <div className={AccountClass.of('card')}>
        <h2 className={AccountClass.of('h2')}>{this.t('account.section.connectedApps')}</h2>
        <p className={AccountClass.of('empty-note')}>{this.t('account.connectedApps.note')}</p>
        {this.error ? <p className={AccountClass.of('error')}>{this.error}</p> : null}
        <div className={AccountClass.of('list')}>
          {this.apps.map((app) => this.renderRow(app))}
          {this.apps.length === 0 ? <p className={AccountClass.of('empty-note')}>{this.t('account.connectedApps.none')}</p> : null}
        </div>
      </div>
    );
  }
}
