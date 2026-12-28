import { ListShell } from '@/components/ui/view/list-shell.client';
import { Alert } from '@/components/ui/view/alert.client';
import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { AdminScope } from '@fromcode119/core/client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { FrameworkIcons } from '@fromcode119/react';
import { Loader } from '@/components/ui/view/loader.client';
import { CertificateHost } from '@/lib/certificates/certificate-host';
import { CertificateDnsTokenCard } from '@/app/certificates/components/certificate-dns-token-card.client';
import { CertificateHostTable } from '@/app/certificates/components/certificate-host-table.client';
import { CertificateStatusNotices } from '@/app/certificates/components/certificate-status-notices.client';
import { CertificateUploadDialog } from '@/app/certificates/components/certificate-upload-dialog.client';
import { CertificatesClient } from '@/lib/certificates/certificates-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminClass } from '@/lib/admin-class';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { CertificateListPoller } from '@/lib/certificates/certificate-list-poller';
import { PendingSavesBar } from '@/components/ui/view/pending-saves-bar.client';

/**
 * Every TLS certificate on the platform, in one list.
 *
 * It answers the question an operator actually has — "what is about to break?" — so it is ordered by
 * what runs out soonest and it includes hosts with no certificate at all.
 *
 * TWO THINGS ARE STATED RATHER THAN ASSUMED. Whether this installation can store a key at all, and
 * whether anything here is actually SERVING what it stores. Without the second, an operator uploads
 * a certificate, sees a green badge, and finds the site still broken — the product having quietly
 * implied something it never checked.
 */
export class CertificatesPageClient extends AdminComponent {
  @state private entries: CertificateHost[] = [];
  @state private encryptionAvailable = false;
  @state private edge: Record<string, unknown> | null = null;
  @state private automation: Record<string, unknown> | null = null;
  /**
   * An operator can land on this SAME platform-wide screen while their session is bound to a site, and
   * the list is silently scoped to that site's hosts underneath them. The subtitle has to say whose
   * hosts these are rather than always claiming platform-wide coverage (see `subtitle` below).
   */
  @state private scope: AdminScope | undefined = AdminScope.PLATFORM;
  @state private isLoading = true;
  @state private loadError = '';
  @state private uploadHost = '';
  @state private uploadError = '';
  @state private isSaving = false;
  private readonly poller = new CertificateListPoller(() => this.load());

  componentDidMount(): void { void this.load(); }

  componentWillUnmount(): void { this.poller.stop(); }

  @bound private async load(): Promise<void> {
    try {
      const result = await CertificatesClient.list();
      this.entries = result.hosts;
      this.encryptionAvailable = result.encryptionAvailable;
      this.edge = result.edge;
      this.automation = result.automation;
      this.scope = AdminScope.resolve(result.scope);
      this.loadError = '';
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t('certificates.couldNotLoadCertificates'));
    } finally {
      this.isLoading = false;
      this.poller.schedule(this.entries.some((entry) => entry.isAwaitingPlatform));
    }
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
      // The api answers a refusal with its REASON CODE, which becomes the one sentence that says
      // which of the two boxes is wrong.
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

  /** Hand a host to the platform. A refusal carries the api's reason, which is shown as-is. */
  @bound private async automate(host: string): Promise<void> {
    await this.switchToAutomatic(host, false);
  }

  /** Same as `automate`, but asks for the DNS-01 variant that also covers `*.<host>`. */
  @bound private async automateWildcard(host: string): Promise<void> {
    await this.switchToAutomatic(host, true);
  }

  /** Says what happens next rather than silently re-reading the list — the row then shows when. */
  private async switchToAutomatic(host: string, wildcard: boolean): Promise<void> {
    const variant = AdminI18n.t(wildcard ? 'certificates.variantAutomaticWildcard' : 'certificates.variantAutomatic');
    try {
      await CertificatesClient.setSource(host, 'automatic', wildcard);
      this.loadError = '';
      const message = AdminI18n.t('certificates.queuedMessage', { host, variant });
      this.runtime.notify.addNotification({ type: NotificationType.SUCCESS, title: AdminI18n.t('certificates.queuedTitle'), message });
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t(wildcard ? 'certificates.couldNotSwitchThisHost2' : 'certificates.couldNotSwitchThisHost'));
    }
    await this.load();
  }

  /**
   * The subtitle claims exactly what `this.scope` says it does — platform-wide only when the read
   * actually was. A bound request answers `forTenant`, so `isSite` means the list below is one site's
   * hosts, and the copy must say "this site", not "this platform". No scope at all (an old/unknown
   * response shape) stays neutral rather than asserting either.
   */
  private get subtitle(): string {
    if (this.scope?.isSite) return AdminI18n.t('certificates.everyAddressThisSiteAnswers');
    if (this.scope?.isPlatform) return AdminI18n.t('certificates.everyAddressThisPlatformAnswers');
    return AdminI18n.t('certificates.whatThisInstallationServesHttps');
  }

  render(): ReactNode {
    if (this.isLoading) return <Loader fullPage />;

    return (
      <div className={`fc-certificates ${AdminClass.of('settings-page')}`}>
        <CompactPageHeader
          theme={this.theme}
          icon={<FrameworkIcons.Lock size={18} strokeWidth={2} />}
          title={AdminI18n.t('certificates.certificates')}
          subtitle={this.subtitle}
        />
        <div className="fc-certificates__body">
        <ListShell title="TLS" count={this.entries.length}>
          <div className="fc-list-band fc-stack">
          <CertificateStatusNotices
            edge={this.edge}
            automation={this.automation}
            encryptionAvailable={this.encryptionAvailable}
          />

          {this.loadError ? <Alert tone="danger">{this.loadError}</Alert> : null}
          </div>

          <CertificateHostTable
            entries={this.entries}
            canUpload={this.encryptionAvailable}
            canAutomate={this.automation?.isAvailable === true}
            canAutomateWildcard={this.automation?.dnsWildcardAvailable === true}
            terminatesTls={this.edge?.tls === true}
            platformAddresses={(this.automation?.platformAddresses as string[]) ?? []}
            checkIntervalMinutes={Number(this.automation?.checkIntervalMinutes ?? 0)}
            showSite
            onUpload={this.openUpload}
            onRemove={this.removeHost}
            onAutomate={this.automate}
            onAutomateWildcard={this.automateWildcard}
          />
        </ListShell>

        {/*
          Only inside a site: the token belongs to whoever owns the DNS, and a site's domain usually
          lives in the customer's own Cloudflare account. In platform scope the same control already
          lives in Settings -> Infrastructure, and showing a second copy of it here would be two
          places writing one value.
        */}
        {this.scope?.isSite ? (
          <>
            <CertificateDnsTokenCard automation={this.automation} onChanged={this.load} />
            <PendingSavesBar />
          </>
        ) : null}
        </div>

        <CertificateUploadDialog
          host={this.uploadHost}
          isOpen={this.uploadHost.length > 0}
          isSaving={this.isSaving}
          error={this.uploadError}
          onClose={this.closeUpload}
          onConfirm={this.confirmUpload}
        />
      </div>
    );
  }
}
