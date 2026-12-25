import { DevtoolsConnection } from '@core/documents/devtools-connection';
import { DocumentResources } from '@core/documents/document-resources';
import { IDocumentPdfInput } from '@core/documents/interfaces/document-pdf-input.interface';
import { IDocumentRenderer } from '@core/documents/interfaces/document-renderer.interface';

/**
 * Prints through a Chromium that runs as a service of its own. One connection and one private browser context
 * per document, both gone at the end: a socket kept to another container dies silently when that restarts.
 */
export class ChromiumDocumentRenderer implements IDocumentRenderer {
  static readonly TIMEOUT_MS = 60_000;
  /** A4 in inches, for a page whose own styles state no size. */
  private static readonly PAPER = { paperWidth: 8.27, paperHeight: 11.69, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };

  /**
   * A peer connection obeys neither the page's policy nor the request handler, so the page has none when `arrange` runs.
   * The policy's sandbox keeps a frame from handing over its own.
   */
  private static readonly NO_PEERS = "for (const name of Object.getOwnPropertyNames(window)) if (/^(webkit)?RTC/.test(name)) delete window[name]";

  readonly configured = true;
  private readonly address: string;
  private readonly hosts: ReadonlySet<string>;

  constructor(config: Record<string, unknown>) {
    const address = new URL(String(config.url ?? '').trim());
    const token = String(config.token ?? '').trim();
    if (token) address.searchParams.set('token', token);
    this.address = address.toString();
    this.hosts = new Set(String(config.hosts ?? '').split(/[\s,]+/).map((host) => host.trim().toLowerCase()).filter(Boolean));
  }

  async pdf(input: IDocumentPdfInput): Promise<Buffer> {
    const connection = await DevtoolsConnection.open(this.address, ChromiumDocumentRenderer.TIMEOUT_MS);
    const ended = new AbortController();
    const timer = setTimeout(() => connection.close(new Error('The document took too long to print')), ChromiumDocumentRenderer.TIMEOUT_MS);
    try {
      return await this.print(connection, input, ended.signal);
    } finally {
      clearTimeout(timer);
      ended.abort();
      connection.close();
    }
  }

  private async print(connection: DevtoolsConnection, input: IDocumentPdfInput, signal: AbortSignal): Promise<Buffer> {
    const { browserContextId } = await connection.send('Target.createBrowserContext', { disposeOnDetach: true });
    try {
      const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank', browserContextId, width: 794, height: 1123 });
      const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true });
      await this.load(connection, sessionId, input.html, signal);
      await this.run(connection, sessionId, 'document.fonts.ready.then(() => undefined)');
      if (input.arrange) {
        await this.run(connection, sessionId, ChromiumDocumentRenderer.NO_PEERS);
        await this.run(connection, sessionId, `(${input.arrange})(document.body)`);
      }
      const { data } = await connection.send('Page.printToPDF', { ...ChromiumDocumentRenderer.PAPER, printBackground: true, preferCSSPageSize: true }, sessionId);
      return Buffer.from(data, 'base64');
    } finally {
      await connection.send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined);
    }
  }

  private async load(connection: DevtoolsConnection, sessionId: string, html: string, signal: AbortSignal): Promise<void> {
    const resources = new DocumentResources(html, this.hosts, signal);
    connection.on('Fetch.requestPaused', (paused) => { resources.answer(connection, sessionId, paused).catch(() => undefined); });
    const loaded = new Promise<void>((resolve) => { connection.on('Page.loadEventFired', () => resolve()); });
    await connection.send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);
    await connection.send('Emulation.setEmulatedMedia', { media: 'print' }, sessionId);
    await connection.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, sessionId);
    await connection.send('Page.enable', {}, sessionId);
    const { errorText } = await connection.send('Page.navigate', { url: DocumentResources.PAGE }, sessionId);
    if (errorText) throw new Error(`The document could not be opened: ${errorText}`);
    await Promise.race([loaded, connection.closed]);
  }

  private async run(connection: DevtoolsConnection, sessionId: string, expression: string): Promise<void> {
    const { exceptionDetails } = await connection.send('Runtime.evaluate', { expression, awaitPromise: true }, sessionId);
    if (exceptionDetails) throw new Error(`The document could not be laid out: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  }
}
