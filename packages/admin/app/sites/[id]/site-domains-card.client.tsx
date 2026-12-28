import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { CertificateHost } from '@/lib/certificates/certificate-host';
import { CertificateHostTable } from '@/app/certificates/components/certificate-host-table.client';
import { CertificateUploadDialog } from '@/app/certificates/components/certificate-upload-dialog.client';
import { CertificatesClient } from '@/lib/certificates/certificates-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Alert } from '@/components/ui/view/alert.client';

/**
 * This site's addresses and what each one serves HTTPS with.
 *
 * The same rows as the platform-wide list, narrowed to one site, because the question "is this
 * site's certificate about to run out" is asked while looking at the site — not while looking at a
 * list of every host on the platform.
 */
export class SiteDomainsCard extends AdminComponent {
  declare props: Pick<SiteDomainsCard, 'tenantId'>;

  @prop declare tenantId: string;

  @state private entries: CertificateHost[] = [];
  @state private encryptionAvailable = false;
  /** Whether this platform's own gateway terminates TLS — decides what "nothing stored" means. */
  @state private terminatesTls = false;
  @state private automation: Record<string, unknown> | null = null;
  @state private isLoading = true;
  @state private loadError = '';
  @state private uploadHost = '';
  @state private uploadError = '';
  @state private isSaving = false;

  componentDidMount(): void {
    void this.load();
  }

  @bound private async load(): Promise<void> {
    try {
      const result = await CertificatesClient.list(this.tenantId);
      this.entries = result.hosts;
      this.encryptionAvailable = result.encryptionAvailable;
      this.terminatesTls = result.edge?.tls === true;
      this.automation = result.automation;
      this.loadError = '';
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t('sites.couldNotLoadCertificates'));
    } finally {
      this.isLoading = false;
    }
  }

  /** Hand a host to the platform. A refusal carries the api's reason, which is shown as-is. */
  @bound private async automate(host: string): Promise<void> {
    try {
      await CertificatesClient.setSource(host, 'automatic');
      this.loadError = '';
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t('sites.couldNotSwitchThisHost'));
    }
    await this.load();
  }

  /** Same as `automate`, but asks for the DNS-01 variant that also covers `*.<host>`. */
  @bound private async automateWildcard(host: string): Promise<void> {
    try {
      await CertificatesClient.setSource(host, 'automatic', true);
      this.loadError = '';
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t('sites.couldNotSwitchThisHost2'));
    }
    await this.load();
  }

  @bound private openUpload(host: string): void {
    this.uploadError = '';
    this.uploadHost = host;
  }

  @bound private closeUpload(): void {
    this.uploadHost = '';
    this.uploadError = '';
  }

  @bound private async confirmUpload(certificatePem: string, privateKeyPem: string): Promise<void> {
    this.isSaving = true;
    try {
      await CertificatesClient.upload(this.uploadHost, certificatePem, privateKeyPem);
      this.closeUpload();
      await this.load();
    } catch (error: any) {
      this.uploadError = CertificatesClient.reasonLabel(String(error?.message || ''));
    } finally {
      this.isSaving = false;
    }
  }

  @bound private async removeHost(host: string): Promise<void> {
    let refusal = '';
    try {
      await CertificatesClient.remove(host);
    } catch (error: any) {
      refusal = String(error?.message || error);
    }
    // After the reload, which clears the message: a refused removal must not look like nothing happened.
    await this.load();
    if (refusal) this.loadError = refusal;
  }

  render(): ReactNode {

    return (
      <Card title={AdminI18n.t('sites.domains')}>
        <p className={`text-sm mb-3 fc-tone-muted`}>
          {AdminI18n.t('sites.theDomainsThisSiteAnswers')}
        </p>

        {this.loadError ? (
          <Alert tone="danger" className="mb-3">{this.loadError}</Alert>
        ) : null}

        {this.isLoading ? (
          <p className={`text-sm fc-tone-muted`}>{AdminI18n.t('sites.loading')}</p>
        ) : (
          <CertificateHostTable
            entries={this.entries}
            canUpload={this.encryptionAvailable}
            canAutomate={this.automation?.isAvailable === true}
            canAutomateWildcard={this.automation?.dnsWildcardAvailable === true}
            terminatesTls={this.terminatesTls}
            platformAddresses={(this.automation?.platformAddresses as string[]) ?? []}
            onUpload={this.openUpload}
            onRemove={this.removeHost}
            onAutomate={this.automate}
            onAutomateWildcard={this.automateWildcard}
          />
        )}

        <CertificateUploadDialog
          host={this.uploadHost}
          isOpen={this.uploadHost.length > 0}
          isSaving={this.isSaving}
          error={this.uploadError}
          onClose={this.closeUpload}
          onConfirm={this.confirmUpload}
        />
      </Card>
    );
  }
}
