import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@fromcode119/core/client';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { IAssistantHistoryEntry } from '@ai/api/forge/interfaces/assistant-history-entry.interface';

export class AssistantSessionStore {
  /** The last piece of work queued for each conversation in this process, so that waiting takes no connection. */
  private static readonly busy = new Map<string, Promise<void>>();

  private static readonly MAX_MESSAGES = 200;
  private static readonly MAX_SESSIONS = 1000;

  constructor(
    private db: IDatabaseManager,
    private keyPrefix: string,
    private group: string,
    private ownerId: string = '',
    private readsUnowned: () => Promise<boolean> = async () => false,
  ) {}

  /**
   * The same store as one person sees it: a conversation is private to the one who started it.
   *
   * One from before owners were kept names nobody. Only who `readsUnowned` allows sees it, and the
   * first of them to go on with it becomes its owner.
   */
  ownedBy(userId: unknown, readsUnowned?: () => Promise<boolean>): AssistantSessionStore {
    return new AssistantSessionStore(this.db, this.keyPrefix, this.group, String(userId ?? ''), readsUnowned);
  }

  private async isMine(session: any): Promise<boolean> {
    return session.ownerId ? session.ownerId === this.ownerId : this.readsUnowned();
  }

  normalizeSessionId(value: any): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 96);
  }

  sessionMetaKey(sessionId: string): string {
    return `${this.keyPrefix}${sessionId}`;
  }

  normalizeHistory(input: any): IAssistantHistoryEntry[] {
    const source = Array.isArray(input) ? input : [];

    return source
      .slice(-AssistantSessionStore.MAX_MESSAGES)
      .map((entry: any) => {
        const role = String(entry?.role || 'user').trim().toLowerCase();
        const content = String(entry?.content || '').trim();
        return {
          role: AssistantRole.resolve(role),
          content,
          ...(Array.isArray(entry?.changes) && entry.changes.length
            ? { changes: entry.changes.map((change: any) => ({ ...change, state: AssistantChangeState.fromValue(String(change.state)) })) }
            : {}),
          ...(entry?.screen?.path ? { screen: entry.screen } : {}),
        };
      })
      .filter((entry) => !!entry.content || !!entry.changes);
  }

  summarizeTitle(history: IAssistantHistoryEntry[], fallback: string = 'Untitled session'): string {
    const firstUser = history.find((entry) => entry.role === AssistantRole.USER && String(entry.content || '').trim());
    const text = String(firstUser?.content || '').replace(/\s+/g, ' ').trim();
    if (!text) return fallback;
    return text.length > 80 ? `${text.slice(0, 79)}...` : text;
  }

  sanitizeSummary(raw: any): any | null {
    if (!raw || typeof raw !== 'object') return null;
    const id = this.normalizeSessionId(raw.id || '');
    if (!id) return null;
    const history = this.normalizeHistory(raw.history);
    return {
      id,
      title: String(raw.title || '').trim() || this.summarizeTitle(history),
      updatedAt: Number(raw.updatedAt || Date.now()) || Date.now(),
      provider: String(raw.provider || '').trim().toLowerCase() || 'openai',
      model: String(raw.model || '').trim(),
      skillId: String(raw.skillId || 'general').trim().toLowerCase() || 'general',
      chatMode:
        String(raw.agentMode || '').trim().toLowerCase() === 'advanced'
          ? 'plan'
          : 'auto',
      sandboxMode: raw.sandboxMode !== false,
      messageCount: history.length,
      lastPlan: raw.lastPlan || null,
      lastUi: raw.lastUi || null,
      lastCheckpoint: raw.lastCheckpoint || null,
      lastActionsCount: Array.isArray(raw.lastActions) ? raw.lastActions.length : 0,
    };
  }

  /**
   * Runs what reads a conversation and writes it back with nothing else writing it in between: an answer that
   * took a minute would otherwise bring back, as still waiting, a change the person saved meanwhile. The lock is
   * the database's: the api may run in several processes.
   */
  async exclusively<T>(sessionId: unknown, work: () => Promise<T>): Promise<T> {
    const key = this.sessionMetaKey(this.normalizeSessionId(sessionId));
    const before = AssistantSessionStore.busy.get(key) ?? Promise.resolve();
    const mine = before.then(() => this.db.withSessionLock(key, work));
    const settled = mine.then(() => undefined, () => undefined);
    AssistantSessionStore.busy.set(key, settled);
    try {
      return await mine;
    } finally {
      if (AssistantSessionStore.busy.get(key) === settled) AssistantSessionStore.busy.delete(key);
    }
  }

  async load(sessionId: string): Promise<any | null> {
    const normalized = this.normalizeSessionId(sessionId);
    if (!normalized) return null;
    const row = await this.db.findOne(SystemConstants.TABLE.META, { key: this.sessionMetaKey(normalized) }).catch(() => null);
    if (!row?.value) return null;
    try {
      const parsed = JSON.parse(String(row.value || '{}'));
      return parsed && typeof parsed === 'object' && (await this.isMine(parsed)) ? parsed : null;
    } catch {
      return null;
    }
  }

  async save(sessionId: string, payload: any): Promise<void> {
    const normalized = this.normalizeSessionId(sessionId);
    if (!normalized) return;
    if (!this.ownerId) throw new Error('A conversation is kept for a signed-in person.');
    const key = this.sessionMetaKey(normalized);
    const existing = await this.db.findOne(SystemConstants.TABLE.META, { key });
    const previous = existing?.value ? JSON.parse(String(existing.value)) : null;
    if (previous && !(await this.isMine(previous))) throw new Error('This conversation belongs to someone else.');
    const value = JSON.stringify({ ...payload, ownerId: previous?.ownerId || this.ownerId });
    if (existing) {
      await this.db.update(SystemConstants.TABLE.META, { key }, { value, group: existing.group || this.group });
      return;
    }
    await this.db.insert(SystemConstants.TABLE.META, { key, value, group: this.group });
  }

  async list(limit: number = 60): Promise<any[]> {
    const rows = await this.db.find(SystemConstants.TABLE.META, {
      where: { group: this.group },
      // The table keeps no date to order by, so all of them are read and the newest are picked below.
      limit: AssistantSessionStore.MAX_SESSIONS,
    });

    const output: any[] = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const key = String(row?.key || '').trim();
      if (!key.startsWith(this.keyPrefix)) continue;
      try {
        const parsed = JSON.parse(String(row?.value || '{}'));
        if (parsed && typeof parsed === 'object' && (await this.isMine(parsed))) {
          const normalizedId = this.normalizeSessionId(parsed.id || key.slice(this.keyPrefix.length));
          if (!normalizedId) continue;
          output.push({
            ...parsed,
            id: normalizedId,
          });
        }
      } catch {
        // ignore invalid rows
      }
    }

    output.sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0));
    return output.slice(0, Math.max(1, Math.min(200, Number(limit) || 60)));
  }

  async remove(sessionId: string): Promise<void> {
    const normalized = this.normalizeSessionId(sessionId);
    if (!(await this.load(normalized))) return;
    await this.db.delete(SystemConstants.TABLE.META, { key: this.sessionMetaKey(normalized) });
  }
}
