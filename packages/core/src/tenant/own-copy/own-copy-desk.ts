import { Logger } from '@core/logging';
import { ExtensionLicence } from '@core/plugin/licence/extension-licence';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { IOwnCopyExtension } from '@core/tenant/own-copy/interfaces/own-copy-extension.interface';
import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';
import { IOwnCopyPacker } from '@core/tenant/own-copy/interfaces/own-copy-packer.interface';
import { IOwnCopyState } from '@core/tenant/own-copy/interfaces/own-copy-state.interface';
import { OwnCopyRecord } from '@core/tenant/own-copy/own-copy-record';
import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';
import { PluginTenantStateService } from '@core/plugin/tenant/plugin-tenant-state-service';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * Handing a sold site over to its buyer, to run on a server of their own.
 *
 * The site that sold it decides that it may be handed over, and issues the key; the workspace itself only
 * sees how far its package is and takes it. So every call on the seller's side is refused for a workspace
 * that site did not sell: a package holds the site's data and the extensions' code.
 */
export class OwnCopyDesk {
  private static packer: IOwnCopyPacker | null = null;
  private static readonly logger = new Logger({ namespace: 'own-copy' });

  constructor(private readonly manager: Pick<IPluginManagerInterface, 'db' | 'plugins'>) {}

  static usePacker(packer: IOwnCopyPacker): void {
    OwnCopyDesk.packer = packer;
  }

  /** What the sold site runs, for the seller to issue a key for. */
  async extensions(sellerSiteId: string, workspaceId: string): Promise<IOwnCopyExtension[]> {
    await this.requireSale(sellerSiteId, workspaceId);
    const enabled = await new PluginTenantStateService(this.manager.db).listEnabled(workspaceId);
    return enabled.map((slug) => this.manager.plugins.get(slug)?.manifest).filter((manifest) => manifest !== undefined && !manifest.bundled)
      .map((manifest) => ({ slug: manifest!.slug, name: manifest!.name, version: String(manifest!.version), needsKey: manifest!.keyWhenHandedOver === true }));
  }

  /**
   * Starts building the package; its state says when it is ready. A package being built is not started
   * twice, unless the build before it never ended (the api restarted under it).
   */
  async handOver(sellerSiteId: string, workspaceId: string, order: IOwnCopyOrder, now = Date.now()): Promise<IOwnCopyState> {
    await this.requireSale(sellerSiteId, workspaceId);
    if (!OwnCopyDesk.packer) throw new Error('This process cannot build a package.');
    const host = ExtensionLicence.host(order.host);
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) throw new Error(`"${order.host}" is not a web address.`);
    if (!ExtensionLicence.open(order.licence, order)?.coversHost(host)) throw new Error('The key does not cover this address.');
    const record = new OwnCopyRecord(this.manager.db, workspaceId);
    const current = await record.state();
    if (current.status === OwnCopyStatus.PREPARING && now - Date.parse(current.askedAt) < OwnCopyRecord.LINK_MS) return current;
    const previous = await record.file();
    await record.write({ status: OwnCopyStatus.PREPARING.value, host, askedAt: new Date(now).toISOString(), readyAt: '', bytes: 0, file: '', linkHash: '', updatesOnly: Boolean(order.updatesOnly) });
    void this.build(record, workspaceId, { ...order, host }, previous);
    return record.state();
  }

  async state(workspaceId: string): Promise<IOwnCopyState> {
    return new OwnCopyRecord(this.manager.db, workspaceId).state();
  }

  private async build(record: OwnCopyRecord, workspaceId: string, order: IOwnCopyOrder, previous: string): Promise<void> {
    try {
      const { file, bytes } = await OwnCopyDesk.packer!.pack(workspaceId, order);
      await record.write({ status: OwnCopyStatus.READY.value, file, bytes, readyAt: new Date().toISOString() });
      if (previous && previous !== file) OwnCopyDesk.packer!.remove(workspaceId, previous);
    } catch (error) {
      OwnCopyDesk.logger.error(`The own copy of "${workspaceId}" could not be built: ${(error as Error)?.message}`, error);
      await record.write({ status: OwnCopyStatus.FAILED.value }).catch(() => undefined);
    }
  }

  private async requireSale(sellerSiteId: string, workspaceId: string): Promise<void> {
    if (!(await WorkspaceSale.soldBy(this.manager.db, workspaceId, sellerSiteId))) throw new Error('This site did not sell that workspace.');
  }
}
