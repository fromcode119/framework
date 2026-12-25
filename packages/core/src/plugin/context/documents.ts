import { IPluginContextDocuments } from '@core/plugin/interfaces/plugin-context-documents.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';

/** `context.documents` — see {@link IPluginContextDocuments}. Built on the HOST: the plugin sends a page and receives a file. */
export class DocumentsContextProxy {
  static createDocumentsProxy(manager: IPluginManagerInterface): IPluginContextDocuments {
    return {
      status: async () => ({ configured: manager.integrations.documents.configured }),
      pdf: async (input) => manager.integrations.documents.pdf({
        html: String(input?.html ?? ''),
        ...(input?.arrange ? { arrange: String(input.arrange) } : {}),
      }),
    };
  }
}
