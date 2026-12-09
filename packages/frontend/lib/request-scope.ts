import { cache } from 'react';
import { RequestScope as DocumentRequestScope } from '@fromcode119/document-plan';

/**
 * The storefront's request memo: the shared scope (`@fromcode119/document-plan`) plus the one thing only
 * this host has — outside a scope, a server component render keeps the memo React `cache()` gives it.
 */
export class RequestScope extends DocumentRequestScope {
  static memo<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return DocumentRequestScope.memo(fn, cache(fn));
  }
}
