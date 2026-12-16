import { IApiTransport } from '../interfaces/api-transport.interface';
import { ServerApiPaths } from './server-api-paths';

/**
 * The api over HTTP, at the deployment's internal addresses. `base` names the address the unversioned internal
 * fetch is joined onto when the caller already holds one (the storefront's proxy rules ask the first server api
 * candidate); without it the deployment's internal api address is read at each call.
 */
export class HttpApiTransport implements IApiTransport {
  constructor(private readonly base?: string) {}

  prefixes(): string[] {
    return ServerApiPaths.getServerApiPrefixes();
  }

  internalBase(): string {
    return this.base ?? ServerApiPaths.buildInternalApiBaseUrl();
  }

  fetch(url: string, init: RequestInit): Promise<Response> {
    return fetch(url, init);
  }
}
