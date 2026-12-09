import { Enum } from '@fromcode119/react-class-components/lang';

/** What a host does with a request once the proxy rules have decided (see `ProxyDecision`). */
export class ProxyAction extends Enum {
  /** Not a document the rules handle: serve it as the host would anyway. */
  static readonly NEXT = new ProxyAction('next');
  /** Serve the document route at the decision's path. */
  static readonly REWRITE = new ProxyAction('rewrite');
  /** A temporary, never stored redirect to the decision's path on the visitor's own host. */
  static readonly REDIRECT = new ProxyAction('redirect');
  /** Answer with the decision's response as it is. */
  static readonly RESPOND = new ProxyAction('respond');

  private constructor(value: string) {
    super(value);
  }
}
