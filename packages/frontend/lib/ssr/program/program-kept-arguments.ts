import { createHash } from 'node:crypto';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { NativeRenderSocket } from '@/lib/ssr/native-render-socket';
import { IProgramKeptPart } from '@/lib/ssr/program/interfaces/program-kept-part.interface';

/**
 * The large parts of a render request that rarely change — the site's dictionary of translations and its
 * frontend configuration, about a megabyte together — kept in the native renderer by name instead of being
 * sent, parsed and converted on every render. A part is named by a hash of its JSON, so a changed dictionary
 * is a new name and an old one is never read by mistake. The renderer forgets the oldest names past its limit
 * and everything when it restarts; it then answers 409, and the part is stored again.
 */
export class ProgramKeptArguments {
  private static readonly KEYS = ['serverTranslations', 'config'] as const;

  private readonly stored = new Set<string>();
  /** The JSON of a part already seen, by the object itself: the dictionary is the same object between renders. */
  private readonly texts = new WeakMap<object, IProgramKeptPart>();

  constructor(private readonly socket: string, private readonly timeoutMs: number) {}

  /** Renders `request` at `path`, sending its kept parts once. The answer of the render itself. */
  async render(path: string, request: IThemeRenderRequest, now: number): Promise<{ status: number; body: string }> {
    const parts = this.parts(request);
    const rest: Record<string, unknown> = { ...request };
    for (const part of parts) delete rest[part.key];
    const body = JSON.stringify({
      args: [rest],
      now,
      shared: parts.map((part) => ({ arg: 0, key: part.key, name: part.name })),
    });
    await this.store(parts.filter((part) => !this.stored.has(part.name)));
    const answer = await NativeRenderSocket.request(this.socket, 'POST', path, body, this.timeoutMs);
    if (answer.status !== 409) return answer;
    // The renderer forgot a part (it restarted, or kept newer ones): store them all again, once.
    for (const part of parts) this.stored.delete(part.name);
    await this.store(parts);
    return NativeRenderSocket.request(this.socket, 'POST', path, body, this.timeoutMs);
  }

  private parts(request: IThemeRenderRequest): IProgramKeptPart[] {
    const parts: IProgramKeptPart[] = [];
    for (const key of ProgramKeptArguments.KEYS) {
      const value = request[key];
      if (!value || typeof value !== 'object') continue;
      let part = this.texts.get(value);
      if (!part || part.key !== key) {
        const text = JSON.stringify(value);
        part = { key, name: `${key}-${createHash('sha1').update(text).digest('hex').slice(0, 20)}`, text };
        this.texts.set(value, part);
      }
      parts.push(part);
    }
    return parts;
  }

  private async store(parts: IProgramKeptPart[]): Promise<void> {
    for (const part of parts) {
      const answer = await NativeRenderSocket.request(this.socket, 'PUT', `/shared/${part.name}`, part.text, this.timeoutMs);
      if (answer.status === 204) this.stored.add(part.name);
    }
  }
}
