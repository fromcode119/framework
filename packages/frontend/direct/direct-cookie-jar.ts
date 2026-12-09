import { IDirectCookie } from '@/direct/interfaces/direct-cookie.interface';

/** The cookies of one request, read the way Next's `request.cookies` and `cookies()` read them. */
export class DirectCookieJar {
  private readonly all: IDirectCookie[];

  constructor(header: string) {
    this.all = DirectCookieJar.parse(header);
  }

  get(name: string): IDirectCookie | undefined {
    return this.all.find((cookie) => cookie.name === name);
  }

  getAll(): IDirectCookie[] {
    return [...this.all];
  }

  has(name: string): boolean {
    return this.get(name) !== undefined;
  }

  private static parse(header: string): IDirectCookie[] {
    const cookies: IDirectCookie[] = [];
    for (const part of String(header || '').split(';')) {
      const at = part.indexOf('=');
      if (at < 0) continue;
      const name = part.slice(0, at).trim();
      if (!name) continue;
      cookies.push({ name, value: DirectCookieJar.decode(part.slice(at + 1).trim()) });
    }
    return cookies;
  }

  private static decode(value: string): string {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
}
