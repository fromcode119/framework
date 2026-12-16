import { NextRequest } from 'next/server';
import { IProxyRequest } from '@fromcode119/document-plan';

/** A Next request as the storefront's proxy rules read it. */
export class NextProxyRequest implements IProxyRequest {
  constructor(private readonly request: NextRequest) {}

  get method(): string {
    return this.request.method;
  }

  get pathname(): string {
    return this.request.nextUrl.pathname;
  }

  get search(): string {
    return this.request.nextUrl.search;
  }

  header(name: string): string {
    return String(this.request.headers.get(name) || '');
  }

  cookie(name: string): string | null {
    return this.request.cookies.get(name)?.value ?? null;
  }
}
