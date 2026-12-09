import { cookies, headers } from 'next/headers';
import type { IRequestContext } from '@fromcode119/document-plan';

/**
 * The visitor's request as Next serves it. The one place the storefront's document logic reads
 * `next/headers`; a read outside a request rejects (Next's `cookies()`/`headers()` throw there), which
 * callers that tolerate "no request" already catch.
 */
export class NextRequestContext implements IRequestContext {
  async cookie(name: string): Promise<string> {
    return (await cookies()).get(name)?.value || '';
  }

  async header(name: string): Promise<string> {
    return (await headers()).get(name) || '';
  }
}
