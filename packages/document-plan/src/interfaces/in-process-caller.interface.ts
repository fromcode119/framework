/** What a call made through `InProcessApiTransport` says about itself; only that transport can attach it. */
export interface IInProcessCaller {
  /** The address of the visitor the call is made for, as the host resolved it; '' when the host did not know it. */
  visitorAddress: string;
}
