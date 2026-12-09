import { IApiTransport } from '../interfaces/api-transport.interface';
import { ServerApiPaths } from './server-api-paths';

/** The api over HTTP, at the deployment's internal addresses. */
export class HttpApiTransport implements IApiTransport {
  prefixes(): string[] {
    return ServerApiPaths.getServerApiPrefixes();
  }

  internalBase(): string {
    return ServerApiPaths.buildInternalApiBaseUrl();
  }

  fetch(url: string, init: RequestInit): Promise<Response> {
    return fetch(url, init);
  }
}
