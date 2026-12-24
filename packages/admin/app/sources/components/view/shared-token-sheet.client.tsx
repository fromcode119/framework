import { ChangeEvent, ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Alert } from '@/components/ui/view/alert.client';
import { Button } from '@/components/ui/view/button.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { Hint } from '@/components/ui/view/hint.client';
import { Input } from '@/components/ui/view/input.client';
import { Select } from '@/components/ui/view/select.client';
import { Switch } from '@/components/ui/view/switch.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { SourceRow } from '@/app/sources/source-row';
import { SourcesApi } from '@/app/sources/sources-api';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The one GitHub token every source without its own is read with.
 *
 * Pasted here, or taken from a source that already holds one — the server copies it, so the token is
 * never shown. The drawer stays open when some sources kept their own token, to name them.
 */
export class SharedTokenSheet extends AdminComponent {
  declare props: Pick<SharedTokenSheet, 'isOpen' | 'stored' | 'rows' | 'onClose' | 'onChanged'>;

  @prop declare isOpen: boolean;
  @prop declare stored: boolean;
  @prop declare rows: SourceRow[];
  @prop declare onClose: () => void;
  @prop declare onChanged: (stored: boolean) => Promise<void>;

  @state private token = '';
  @state private from = '';
  @state private everywhere = false;
  @state private busy = false;
  @state private confirming = false;
  @state private failure = '';
  @state private kept: string[] = [];

  private get withOwnToken(): SourceRow[] {
    return this.rows.filter((row) => Boolean(row.build?.hasGitSecret));
  }

  @bound private setToken(event: ChangeEvent<HTMLInputElement>): void {
    this.token = event.target.value;
    if (this.token) this.from = '';
  }

  @bound private setFrom(value: string): void {
    this.from = value;
    if (value) this.token = '';
  }

  @bound private setEverywhere(value: boolean): void {
    this.everywhere = value;
  }

  @bound private askRemove(): void {
    this.confirming = true;
  }

  @bound private cancelRemove(): void {
    this.confirming = false;
  }

  @bound private close(): void {
    this.token = '';
    this.from = '';
    this.everywhere = false;
    this.failure = '';
    this.kept = [];
    this.onClose();
  }

  @bound private async save(): Promise<void> {
    this.busy = true;
    this.failure = '';
    this.kept = [];
    try {
      const source = this.withOwnToken.find((row) => row.id === this.from);
      const answer = await SourcesApi.saveSharedToken({ token: this.token, type: source?.type, slug: source?.slug, useEverywhere: this.everywhere });
      await this.onChanged(answer.stored);
      this.runtime.notify.addNotification({ title: AdminI18n.t('sources.githubToken'), message: AdminI18n.t('sources.sharedTokenSaved'), type: NotificationType.SUCCESS });
      if (!answer.kept.length) return this.close();
      this.token = '';
      this.from = '';
      this.kept = answer.kept;
    } catch (err: any) {
      this.failure = err?.message || AdminI18n.t('common.unknownError');
    } finally {
      this.busy = false;
    }
  }

  @bound private async remove(): Promise<void> {
    this.busy = true;
    try {
      const answer = await SourcesApi.removeSharedToken();
      await this.onChanged(answer.stored);
      this.close();
    } catch (err: any) {
      this.failure = err?.message || AdminI18n.t('common.unknownError');
    } finally {
      this.busy = false;
      this.confirming = false;
    }
  }

  private renderFields(): ReactNode {
    const sources = this.withOwnToken;
    return (
      <div className="fc-form-stack">
        <Hint>{AdminI18n.t('sources.sharedTokenHint')}</Hint>
        <div className="space-y-2">
          <Input label={AdminI18n.t('sources.githubToken')} type="password" autoComplete="new-password" value={this.token} onChange={this.setToken} />
          <p className="text-xs leading-5 fc-tone-muted">{AdminI18n.t(this.stored ? 'sources.aTokenIsAlreadyStored' : 'sources.noTokenConfigured')}</p>
        </div>
        {sources.length ? (
          <>
            <Select searchable clearable label={AdminI18n.t('sources.takeTokenFromSource')} value={this.from} options={sources.map((row) => ({ label: row.id, value: row.id }))} onChange={this.setFrom} />
            <Switch checked={this.everywhere} onChange={this.setEverywhere} label={AdminI18n.t('sources.useTokenForAll')} description={AdminI18n.t('sources.useTokenForAllHint')} />
          </>
        ) : null}
        {this.kept.length ? <Alert tone="warning">{AdminI18n.t('sources.tokenKeptBy', { sources: this.kept.join(', ') })}</Alert> : null}
        {this.stored ? <div><Button variant={ButtonVariant.OUTLINE} onClick={this.askRemove} disabled={this.busy}>{AdminI18n.t('sources.remove')}</Button></div> : null}
      </div>
    );
  }

  render(): ReactNode {
    return (
      <>
        <EditSheet isOpen={this.isOpen} title={AdminI18n.t('sources.githubToken')} onClose={this.close} onSave={this.save} saving={this.busy && !this.confirming} error={this.failure || undefined}>
          {this.renderFields()}
        </EditSheet>
        <ConfirmDialog
          isOpen={this.confirming}
          onClose={this.cancelRemove}
          onConfirm={this.remove}
          title={AdminI18n.t('sources.removeSharedTokenTitle')}
          description={AdminI18n.t('sources.removeSharedTokenHint')}
          confirmLabel={AdminI18n.t('sources.remove')}
          variant={ButtonVariant.DANGER}
          isLoading={this.busy}
        />
      </>
    );
  }
}
