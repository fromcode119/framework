import { vi } from 'vitest';
import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';
import { AssistantConversation } from '@ai/api/forge/assistant-conversation';
import { AssistantSessionStore } from '@ai/api/forge/session-store';
import { AssistantChangeHandler } from '@ai/api/helpers/assistant-change-handler';

/** The conversation table, and a site whose opening hours the assistant wants to change. */
class Desk {
  readonly rows = new Map<string, any>();
  hours = '9–17';
  /** A second value the change carries, equal to the site's when it was proposed. */
  phone?: string;
  readonly locked: string[] = [];
  readonly store = new AssistantSessionStore({
    findOne: async (_t: string, { key }: any) => this.rows.get(key) ?? null,
    find: async () => [...this.rows.values()],
    insert: async (_t: string, row: any) => { this.rows.set(row.key, row); },
    update: async (_t: string, { key }: any, data: any) => { this.rows.set(key, { ...this.rows.get(key), ...data }); },
    delete: async (_t: string, { key }: any) => this.rows.delete(key),
    withSessionLock: async (name: string, work: () => Promise<unknown>) => { this.locked.push(name); return work(); },
  } as any, 's.', 'chat');

  async propose(): Promise<string> {
    const changes = AssistantConversation.proposed([this.write('10–18', { title: 'Работно време', rows: [{ field: 'hours', label: 'Часове', before: '9–17', after: '10–18' }] })]);
    await this.store.ownedBy(1).save('one', { id: 'one', history: [{ role: AssistantRole.USER, content: 'Смени' }, { role: AssistantRole.ASSISTANT, content: 'Ето', changes }] });
    return changes[0].id;
  }

  async decide(changeId: string, decision: string, user = 1): Promise<any> {
    let status = 200;
    let body: any;
    const res: any = { status: (code: number) => { status = code; return res; }, json: (value: any) => { body = JSON.parse(JSON.stringify(value)); return res; } };
    await AssistantChangeHandler.handle({ params: { id: 'one', changeId }, body: { decision }, user: { id: user }, headers: {} } as any, res, {
      sessions: this.store.ownedBy(user), emitAssistantTelemetry: vi.fn(), createAssistantRuntime: () => ({ executeActions: this.run }),
    } as any);
    return { status, ...body };
  }

  private write(hours: string, preview?: any): any {
    return { type: AssistantActionType.MCP_CALL, tool: 'content.update', input: { id: 7, data: { hours } }, preview };
  }

  private readonly run = async ({ actions, dryRun }: any) => {
    const before = this.hours;
    const after = actions[0].input.data.hours;
    if (!dryRun) this.hours = after;
    return { results: [{ ok: true, output: { changedFields: [{ field: 'hours', before, after }, ...(this.phone ? [{ field: 'phone', before: this.phone, after: '123' }] : [])] }, undo: dryRun ? undefined : this.write(before) }] };
  };
}

describe('the answer to a proposed change', () => {
  it('saves it once, and puts the old value back', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    expect((await desk.decide(id, 'save')).change.state).toBe('saved');
    expect(desk.hours).toBe('10–18');
    expect((await desk.decide(id, 'save')).status).toBe(409);
    // Held in the database, for an api of several processes.
    expect(desk.locked).toEqual(['s.one', 's.one']);
    expect((await desk.decide(id, 'restore')).change.state).toBe('restored');
    expect(desk.hours).toBe('9–17');
  });

  it('refuses it without touching the site, and still says so when the conversation is opened again', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    await desk.decide(id, 'refuse');
    const history = desk.store.normalizeHistory((await desk.store.ownedBy(1).load('one')).history);
    expect(AssistantConversation.findChange(history, id)?.state.value).toBe('refused');
    expect(AssistantConversation.forModel(history)[1].content).toContain('refused');
    expect(desk.hours).toBe('9–17');
  });

  it('writes nothing over a value somebody changed in the meantime, and shows the new one', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    desk.hours = '8–16';
    const answer = await desk.decide(id, 'save');
    expect(answer).toMatchObject({ moved: true, change: { state: 'waiting', action: { preview: { rows: [{ before: '8–16', after: '10–18' }] } } } });
    expect(desk.hours).toBe('8–16');
    await desk.decide(id, 'save');
    expect(desk.hours).toBe('10–18');
  });

  it('does not write a value that was not among those shown', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    desk.phone = '999';
    const answer = await desk.decide(id, 'save');
    expect(answer).toMatchObject({ moved: true, change: { state: 'waiting', action: { preview: { rows: [{ field: 'hours' }, { field: 'phone', before: '999', after: '123' }] } } } });
    expect(desk.hours).toBe('9–17');
  });

  it('keeps a conversation to the person who started it', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    expect((await desk.decide(id, 'save', 2)).status).toBe(404);
    expect(await desk.store.ownedBy(2).list()).toEqual([]);
    await expect(desk.store.ownedBy(2).save('one', { id: 'one' })).rejects.toThrow('someone else');
    await desk.store.ownedBy(2).remove('one');
    expect(await desk.store.ownedBy(1).list()).toHaveLength(1);
  });

  it('tells the reasons a provider gives no answer apart', () => {
    const reason = (message: string) => AssistantFailureReason.of(message).value;
    expect(reason('OpenAI request failed: 429 insufficient_quota')).toBe('credit');
    expect(reason('429 Too Many Requests')).toBe('busy');
    expect(reason('Incorrect API key provided')).toBe('key');
    expect(reason('fetch failed')).toBe('unreachable');
    expect(reason('something odd')).toBe('other');
  });

  it('shows a conversation without an owner to an administrator only, and keeps it from everybody else', async () => {
    const desk = new Desk();
    desk.rows.set('s.old', { key: 's.old', value: JSON.stringify({ id: 'old', history: [] }), group: 'chat' });
    const plain = desk.store.ownedBy(2);
    expect(await plain.load('old')).toBeNull();
    expect(await plain.list()).toEqual([]);
    await expect(plain.save('old', { id: 'old' })).rejects.toThrow('someone else');
    const administrator = desk.store.ownedBy(1, async () => true);
    expect((await administrator.list()).map((entry) => entry.id)).toEqual(['old']);
    await administrator.save('old', { id: 'old', history: [] });
    expect(JSON.parse(desk.rows.get('s.old').value).ownerId).toBe('1');
  });

  it('carries a change out once, however quickly it is pressed again', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    const answers = await Promise.all([desk.decide(id, 'save'), desk.decide(id, 'save')]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
  });

  it('is not brought back as waiting by an answer that was being written meanwhile', async () => {
    const desk = new Desk();
    const id = await desk.propose();
    const store = desk.store.ownedBy(1);
    let write!: () => void;
    const answer = store.exclusively('one', async () => { await new Promise<void>((resolve) => { write = resolve; }); });
    const saved = desk.decide(id, 'save');
    await Promise.resolve();
    expect(desk.hours).toBe('9–17');
    write();
    await answer;
    expect((await saved).change.state).toBe('saved');
  });
});
