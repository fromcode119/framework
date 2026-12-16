import { DocumentNotFound } from '../document-not-found';
import { DocumentRedirect } from '../document-redirect';
import { IApiTransport } from '../interfaces/api-transport.interface';
import { IRequestContext } from '../interfaces/request-context.interface';
import { IServerApiHostOptions } from '../interfaces/server-api-host-options.interface';
import { RequestScope } from '../request-scope';

/**
 * The seam between the server api calls and whoever is running them. A host calls `configure` once; the
 * calls then read the transport, the visitor's request and the control-flow test from here. Unconfigured
 * is an error, never a guess: there is no default transport and no default request.
 */
export class ServerApiHost {
  private static options: IServerApiHostOptions | null = null;

  static configure(options: IServerApiHostOptions): void {
    ServerApiHost.options = options;
  }

  static transport(): IApiTransport {
    return ServerApiHost.configured().transport;
  }

  /** The request scoped by `RequestScope.run`, else the host's own. */
  static context(): IRequestContext {
    return RequestScope.context() ?? ServerApiHost.configured().context;
  }

  /** A document signal is always control flow; the host adds its own. */
  static isControlFlow(error: unknown): boolean {
    if (error instanceof DocumentRedirect || error instanceof DocumentNotFound) return true;
    return ServerApiHost.options?.isControlFlow(error) ?? false;
  }

  private static configured(): IServerApiHostOptions {
    if (!ServerApiHost.options) throw new Error('ServerApiHost is not configured: the host must call ServerApiHost.configure before any server api call');
    return ServerApiHost.options;
  }
}
