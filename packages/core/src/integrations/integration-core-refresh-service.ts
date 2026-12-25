import { IDocumentRenderer } from '@core/documents/interfaces/document-renderer.interface';
import { UnconfiguredDocumentRenderer } from '@core/documents/unconfigured-document-renderer';
import { DocumentsIntegrationDefinition } from '@core/integrations/providers/documents-integration-definition';
import { ProjectPaths } from '@core/config/paths';
import path from 'path';
import { EmailFactory, EmailManager } from '@fromcode119/email';
import { IEmailDriver } from '@fromcode119/email';
import { MediaManager, StorageFactory } from '@fromcode119/media';
import { PrivateStorageDriverFactory } from '@core/integrations/providers/private-storage-driver-factory';
import { CacheManager, CacheFactory } from '@fromcode119/cache';
import { QueueManager, LocalQueueAdapter } from '@fromcode119/queue';
import { Logger } from '@core/logging';
import { IntegrationRegistry } from '@core/integrations/integration-registry';
import { MultiProviderEmailSender } from '@core/integrations/multi-provider-email-sender';

/**
 * IntegrationCoreRefreshService
 *
 * Resolves and instantiates the three built-in core integrations (email, storage,
 * cache), applying the same fallback drivers on failure. Extracted from
 * IntegrationManager to keep that class under the size limit; the manager assigns
 * the returned instances to its public fields and keeps its public refresh methods.
 */
export class IntegrationCoreRefreshService {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly logger: Logger,
    private readonly projectRoot: string,
  ) {}

  async refreshEmail(preferStored: boolean): Promise<{ email: IEmailDriver; resolved: any }> {
    try {
      const resolvedInstances = await this.registry.instantiateMany<EmailManager>('email', {
        preferStored,
        context: { projectRoot: this.projectRoot, logger: this.logger }
      });
      if (!resolvedInstances.length) {
        throw new Error('No email providers resolved');
      }

      if (resolvedInstances.length === 1) {
        const only = resolvedInstances[0];
        this.logger.info(`Email integration active: ${only.resolved.providerKey} (${only.resolved.source})`);
        return { email: only.instance, resolved: only.resolved };
      }

      const email = new MultiProviderEmailSender(
        resolvedInstances.map((entry) => ({ key: entry.resolved.providerKey, sender: entry.instance })),
        this.logger
      );
      const providerKeys = resolvedInstances.map((entry) => entry.resolved.providerKey).join(', ');
      this.logger.info(`Email integrations active (fan-out): ${providerKeys} (stored)`);
      return { email, resolved: resolvedInstances.map((entry) => entry.resolved) };
    } catch (error: any) {
      this.logger.error(`Failed to initialize email integration: ${error.message}. Falling back to mock driver.`);
      return { email: new EmailManager(EmailFactory.create('mock', {})), resolved: null };
    }
  }

  async refreshStorage(preferStored: boolean): Promise<{ storage: MediaManager; resolved: any }> {
    try {
      const { instance, resolved } = await this.registry.instantiate<MediaManager>('storage', {
        preferStored,
        context: { projectRoot: this.projectRoot, logger: this.logger }
      });
      this.logger.info(`Storage integration active: ${resolved.providerKey} (${resolved.source})`);
      return { storage: instance, resolved };
    } catch (error: any) {
      this.logger.error(`Failed to initialize storage integration: ${error.message}. Falling back to default local driver.`);
      // Fallback to local driver to prevent system-wide crashes
      // The BASE, with the site's subdirectory applied per request below rather than captured here:
      // this runs at boot and on a settings change, where there is no request and therefore no site.
      const uploadDir = ProjectPaths.getUploadsRoot();
      const publicUrl = process.env.STORAGE_PUBLIC_URL || '/uploads';
      return {
        storage: new MediaManager({
          [MediaManager.PUBLIC_SPACE]: StorageFactory.create('local', {
            uploadDir: () => ProjectPaths.withTenantSubdirectory(uploadDir),
            sharedDir: uploadDir,
            publicUrlBase: publicUrl,
          }),
          [PrivateStorageDriverFactory.SPACE]: PrivateStorageDriverFactory.create(uploadDir),
        }),
        resolved: null,
      };
    }
  }

  /**
   * The queue falls back to the in-process adapter rather than throwing: a broker that cannot be reached
   * must not stop the server booting, and running jobs in memory is degraded, not broken. The log line
   * is the only thing that says so, which is why it is an error and names the driver.
   */
  async refreshQueue(preferStored: boolean): Promise<{ queue: QueueManager; resolved: any }> {
    try {
      const { instance, resolved } = await this.registry.instantiate<QueueManager>('queue', {
        preferStored,
        context: { projectRoot: this.projectRoot, logger: this.logger }
      });
      this.logger.info(`Queue integration active: ${resolved.providerKey} (${resolved.source})`);
      return { queue: instance, resolved };
    } catch (error: any) {
      this.logger.error(
        `Failed to initialize queue integration: ${error.message}. Falling back to the in-process adapter: `
        + 'jobs will not survive a restart and are not shared between instances.',
      );
      return { queue: new QueueManager(new LocalQueueAdapter()), resolved: null };
    }
  }

  async refreshCache(preferStored: boolean): Promise<{ cache: CacheManager; resolved: any }> {
    try {
      const { instance, resolved } = await this.registry.instantiate<CacheManager>('cache', {
        preferStored,
        context: { projectRoot: this.projectRoot, logger: this.logger }
      });
      this.logger.info(`Cache integration active: ${resolved.providerKey} (${resolved.source})`);
      return { cache: instance, resolved };
    } catch (error: any) {
      this.logger.error(`Failed to initialize cache integration: ${error.message}. Falling back to memory driver.`);
      return { cache: new CacheManager(CacheFactory.create('memory', {})), resolved: null };
    }
  }

  /** Without its browser the platform prints nothing and says so; it never stops the server booting. */
  async refreshDocuments(): Promise<IDocumentRenderer> {
    try {
      const context = { projectRoot: this.projectRoot, logger: this.logger };
      return (await this.registry.instantiate<IDocumentRenderer>(DocumentsIntegrationDefinition.KEY, { preferStored: true, context })).instance;
    } catch (error: any) {
      this.logger.error(`Failed to initialize PDF documents: ${error.message}. None are printed until it is corrected.`);
      return new UnconfiguredDocumentRenderer();
    }
  }
}
