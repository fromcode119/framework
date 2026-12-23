import { Logger } from '@core/logging';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { PluginConsentSet } from '@core/plugin/consent/plugin-consent-set';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';
import { OwnCopyContents } from '@core/tenant/own-copy/own-copy-contents';

/**
 * Switches on the plugins a handed-over package came with, at its first start on its own server.
 *
 * A plugin that appears on a server waits there for an administrator's approval. The ones in the package were
 * approved and running where the site comes from, and the site's data has nowhere to land until they have made
 * their tables — so their approval comes with the package. Once: a later version that asks for more waits
 * for the administrator like anywhere else.
 */
export class OwnCopyFirstStart {
  private static readonly logger = new Logger({ namespace: 'own-copy' });

  static async run(manager: { getPlugins(): ILoadedPlugin[]; enable(slug: string, options: { approve: readonly string[]; recursive: boolean }): Promise<unknown> }): Promise<string[]> {
    const contents = OwnCopyContents.read();
    if (!contents || contents.pluginsOn) return [];
    const waiting = manager.getPlugins().filter((plugin) => contents.plugins.includes(plugin.manifest.slug) && plugin.heldReason === PluginHeldReason.AWAITING_APPROVAL);
    const failed: string[] = [];
    for (const plugin of waiting) {
      try {
        await manager.enable(plugin.manifest.slug, { approve: PluginConsentSet.of(plugin.manifest), recursive: true });
        OwnCopyFirstStart.logger.info(`"${plugin.manifest.slug}" came with this site's own copy and is on.`);
      } catch (error) {
        failed.push(plugin.manifest.slug);
        OwnCopyFirstStart.logger.error(`"${plugin.manifest.slug}" came with this site's own copy and could not be switched on: ${(error as Error)?.message}`);
      }
    }
    if (!failed.length && manager.getPlugins().length) OwnCopyContents.write({ ...contents, pluginsOn: true });
    return failed;
  }
}
