import crypto from 'crypto';
import { PlatformMetaStore, SystemConstants } from '@fromcode119/core';
import { IPluginInstallOperationState } from '@api/services/interfaces/plugin-install-operation-state.interface';
import { IPluginUpdateRequest } from '@api/services/interfaces/plugin-update-request.interface';

/**
 * The plugin updates asked for while the platform is being updated, in the order they were asked for.
 *
 * Kept in the database: the update replaces the api that took the request, and the api that carries it
 * out is the next one. To the console a waiting request is an operation that has not begun, under the id
 * the operation will have, so it is followed from the press of the button to the end.
 */
export class PluginUpdateQueue {
  /** The operation slug of a batch of every available update. */
  static readonly ALL = 'all';
  /** A request taken this long ago and still here was taken by an api that stopped before starting it. */
  private static readonly TAKEN_FOR_MS = 60 * 1000;
  private static readonly KEY = SystemConstants.META_KEY.PLUGINS_UPDATE_QUEUE;
  private static readonly ATTEMPTS = 5;

  private readonly meta: PlatformMetaStore;

  constructor(db: any) {
    this.meta = new PlatformMetaStore(db);
  }

  /** Asking twice for the same plugin keeps one request: the first one's place, the last one's version. */
  async add(slug: string, version = ''): Promise<IPluginInstallOperationState> {
    let request: IPluginUpdateRequest = { id: crypto.randomUUID(), slug, version, requestedAt: new Date().toISOString() };
    await this.change((requests) => {
      const same = requests.find((entry) => entry.slug === slug && !entry.takenAt);
      if (same) request = { ...same, version };
      return same ? requests.map((entry) => (entry === same ? request : entry)) : [...requests, request];
    });
    return PluginUpdateQueue.asOperation(request);
  }

  /** The request with this id, or the next in turn, as the operation it will become. */
  async waiting(id?: string): Promise<IPluginInstallOperationState | null> {
    const requests = await this.requests();
    const request = id ? requests.find((entry) => entry.id === id) : requests[0];
    return request ? PluginUpdateQueue.asOperation(request) : null;
  }

  async isEmpty(): Promise<boolean> {
    return !(await this.requests()).length;
  }

  /** Takes the next request for this api alone; null when there is none, or another api has just taken it. */
  async take(): Promise<IPluginUpdateRequest | null> {
    let taken: IPluginUpdateRequest | null = null;
    await this.change((requests) => {
      const [next, ...rest] = requests;
      const free = next && !(Date.now() - Date.parse(next.takenAt ?? '') < PluginUpdateQueue.TAKEN_FOR_MS);
      taken = free ? { ...next, takenAt: new Date().toISOString() } : null;
      return taken ? [taken, ...rest] : requests;
    });
    return taken;
  }

  async remove(id: string): Promise<void> {
    await this.change((requests) => requests.filter((entry) => entry.id !== id));
  }

  /** Several apis write here, so a change is kept only when nobody wrote in between; otherwise it is made again. */
  private async change(next: (requests: IPluginUpdateRequest[]) => IPluginUpdateRequest[]): Promise<void> {
    for (let attempt = 0; attempt < PluginUpdateQueue.ATTEMPTS; attempt += 1) {
      const stored = await this.meta.read(PluginUpdateQueue.KEY);
      const requests = PluginUpdateQueue.parse(stored);
      const changed = next(requests);
      if (changed === requests) return;
      const value = changed.length ? JSON.stringify(changed) : '';
      if (stored === null) return this.meta.write(PluginUpdateQueue.KEY, value);
      if (await this.meta.replace(PluginUpdateQueue.KEY, stored, value)) return;
    }
    throw new Error('The queue of plugin updates is being changed by others. Try again.');
  }

  private async requests(): Promise<IPluginUpdateRequest[]> {
    return PluginUpdateQueue.parse(await this.meta.read(PluginUpdateQueue.KEY));
  }

  private static parse(stored: string | null): IPluginUpdateRequest[] {
    return stored ? JSON.parse(stored) : [];
  }

  private static asOperation(request: IPluginUpdateRequest): IPluginInstallOperationState {
    return {
      id: request.id,
      pluginSlug: request.slug,
      kind: 'queued plugin update',
      status: 'running',
      phase: 'waiting-for-platform',
      message: 'Waiting for the platform update to finish...',
      messageKey: 'waitingForPlatform',
      startedAt: request.requestedAt,
      updatedAt: new Date().toISOString(),
      dependencySlugs: [],
      migrationNames: [],
      ...(request.version ? { targets: { [request.slug]: request.version } } : {}),
    };
  }
}
