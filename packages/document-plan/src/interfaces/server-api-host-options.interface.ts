import { IApiTransport } from './api-transport.interface';
import { IRequestContext } from './request-context.interface';

/** What a host supplies once, at startup, to run the server api seam: its transport, its request reader and what counts as its control flow. */
export interface IServerApiHostOptions {
  transport: IApiTransport;
  /** The request being served when none is scoped explicitly (`RequestScope.run(..., { context })`). */
  context: IRequestContext;
  /** True for an error the host uses to steer a render (a redirect, a bail-out); it must reach the host untouched. */
  isControlFlow(error: unknown): boolean;
}
