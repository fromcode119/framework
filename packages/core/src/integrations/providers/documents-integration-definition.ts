import { ChromiumDocumentRenderer } from '@core/documents/chromium-document-renderer';
import { IDocumentRenderer } from '@core/documents/interfaces/document-renderer.interface';
import { UnconfiguredDocumentRenderer } from '@core/documents/unconfigured-document-renderer';
import { IntegrationConfigFieldType } from '@core/integrations/enums/integration-config-field-type.enum';
import { IIntegrationTypeDefinition } from '@core/integrations/interfaces/integration-type-definition.interface';

/**
 * PDF documents. A plugin has no network of its own, so it cannot reach a browser to print with; the platform
 * prints for it (`context.documents`). The browser is a service beside the api — `deploy/docker-compose.pdf.yml`
 * runs one and states its address in the environment, which holds until a choice is saved here.
 */
export class DocumentsIntegrationDefinition {
  static readonly KEY = 'documents';
  private static readonly HOSTS = 'fonts.googleapis.com, fonts.gstatic.com';

  static readonly definition: IIntegrationTypeDefinition<IDocumentRenderer> = {
    key: DocumentsIntegrationDefinition.KEY,
    label: 'PDF documents',
    description: 'The browser that prints the documents plugins make: booklets, analyses, certificates.',
    defaultProvider: 'none',
    // One browser prints for every site; a site is told nothing of it and cannot change it.
    platformOnly: true,
    resolveFromEnv: () => {
      const url = process.env.PDF_RENDERER_URL;
      if (!url) return null;
      return { provider: 'chromium', config: { url, token: process.env.PDF_RENDERER_TOKEN, hosts: DocumentsIntegrationDefinition.HOSTS } };
    },
    providers: [
      {
        key: 'none',
        label: 'Not set up',
        description: 'No designed PDF is made. A plugin that can prints a simpler one of its own.',
        create: () => new UnconfiguredDocumentRenderer(),
      },
      {
        key: 'chromium',
        label: 'Chromium',
        description: 'A Chromium that runs as its own service, such as browserless.',
        fields: [
          { name: 'url', label: 'Address', type: IntegrationConfigFieldType.TEXT, required: true, placeholder: 'ws://pdf-renderer:3000/chromium' },
          { name: 'token', label: 'Token', type: IntegrationConfigFieldType.PASSWORD, required: false },
          { name: 'hosts', label: 'Sites a document may load from', type: IntegrationConfigFieldType.TEXT, required: false, defaultValue: DocumentsIntegrationDefinition.HOSTS, description: 'Host names, separated by commas: where a document may take fonts and pictures from. Everything else is blocked.' },
        ],
        create: (config) => new ChromiumDocumentRenderer(config ?? {}),
      },
    ],
  };
}
