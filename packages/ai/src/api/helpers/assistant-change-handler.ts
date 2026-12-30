import { Request, Response } from 'express';
import { CoercionUtils } from '@fromcode119/core';
import { AgentChangePreview } from '@ai/admin-assistant-runtime/agent/agent-change-preview';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangePart } from '@ai/api/helpers/assistant-change-part';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';
import { AssistantConversation } from '@ai/api/forge/assistant-conversation';
import { IControllerDeps } from '@ai/api/helpers/interfaces/controller-deps.interface';

/**
 * The person's answer to a proposed change: save it, refuse it, or put the old values back.
 *
 * What runs is the change kept in the conversation, never one the browser sends, so what is written is
 * what was shown. And if the record moved on since it was shown, nothing is written: the change comes
 * back with the values as they are now, to be looked at again.
 */
export class AssistantChangeHandler {
  static async handle(req: Request, res: Response, deps: IControllerDeps): Promise<Response> {
    // One at a time in a conversation: pressed twice, a refund or an email would otherwise go out twice.
    return deps.sessions.exclusively(req.params?.id, () => AssistantChangeHandler.decide(req, res, deps));
  }

  private static async decide(req: Request, res: Response, deps: IControllerDeps): Promise<Response> {
    const decision = AssistantChangeDecision.fromValue(CoercionUtils.toString(req.body?.decision));
    if (!decision) return res.status(400).json({ error: 'decision must be save, refuse or restore' });

    const sessionId = deps.sessions.normalizeSessionId(req.params?.id);
    const session = await deps.sessions.load(sessionId);
    const history = deps.sessions.normalizeHistory(session?.history);
    const change = AssistantConversation.findChange(history, String(req.params?.changeId));
    if (!change) return res.status(404).json({ error: 'There is no such change in this conversation' });
    if (change.state !== decision.from) return res.status(409).json({ error: `This change is already ${change.state.value}`, change });

    const keep = async (next: IAssistantChange) => {
      await deps.sessions.save(sessionId, { ...session, updatedAt: Date.now(), history: AssistantConversation.replaceChange(history, next) });
      return next;
    };
    if (decision === AssistantChangeDecision.REFUSE) return res.json({ change: await keep({ ...change, state: decision.to }) });

    return AssistantChangeHandler.carryOut(req, res, deps, { sessionId, decision, change: AssistantChangePart.of(change, decision, req.body?.fields), keep });
  }

  private static async carryOut(req: Request, res: Response, deps: IControllerDeps, asked: {
    sessionId: string; decision: AssistantChangeDecision; change: IAssistantChange; keep: (next: IAssistantChange) => Promise<IAssistantChange>;
  }): Promise<Response> {
    const { sessionId, decision, change, keep } = asked;
    const action = decision === AssistantChangeDecision.SAVE ? change.action : change.undo;
    if (!action) return res.status(409).json({ error: 'This change cannot be taken back', change });

    const run = async (dryRun: boolean) => {
      const { results } = await deps.createAssistantRuntime(req).executeActions({
        actions: [action], dryRun, context: { user: (req as any).user, headers: req.headers, cookies: (req as any).cookies },
      });
      return results[0];
    };
    const now = await run(true);
    if (!now.ok) return res.status(422).json({ error: now.error, change });
    const moved = AssistantChangeHandler.movedOn(change, decision, now.output);
    if (moved) return res.json({ change: await keep(moved), moved: true });

    const written = await run(false);
    if (!written.ok) return res.status(422).json({ error: written.error, change });
    await deps.emitAssistantTelemetry(`change.${decision.to.value}`, { sessionId, tool: action.tool });
    // A new record has a page to open only from now on.
    const preview = change.action.preview;
    const target = preview?.target ?? AgentChangePreview.targetOf(written.output);
    return res.json({ change: await keep({
      ...change,
      action: { ...change.action, preview: preview && { ...preview, target } },
      state: decision.to,
      undo: decision === AssistantChangeDecision.SAVE ? written.undo as IAssistantRuntimeAction : undefined,
    }) });
  }

  /** The change as it reads now, when a value under it is no longer the one the person was shown. */
  private static movedOn(change: IAssistantChange, decision: AssistantChangeDecision, output: any): IAssistantChange | undefined {
    const preview = change.action.preview;
    if (!preview || !Array.isArray(output?.changedFields)) return undefined;
    const current = new Map<string, unknown>(output.changedFields.map((entry: any) => [entry.field, entry.before ?? null]));
    const saving = decision === AssistantChangeDecision.SAVE;
    const moved = preview.rows.some((row) => current.has(row.field) && JSON.stringify(current.get(row.field)) !== JSON.stringify(saving ? row.before : row.after));
    // A value that would change now and was not among those shown: approving the rest does not approve it.
    const unseen = output.changedFields.filter((entry: any) => !preview.rows.some((row) => row.field === entry.field))
      .map(({ field, before, after }: any) => ({
        field, label: AgentChangePreview.labelOf(field), before: (saving ? before : after) ?? null, after: (saving ? after : before) ?? null,
      }));
    if (!moved && unseen.length === 0) return undefined;
    const rows = preview.rows.map((row) => (current.has(row.field) ? { ...row, [saving ? 'before' : 'after']: current.get(row.field) } : row));
    return { ...change, action: { ...change.action, preview: { ...preview, rows: [...rows, ...unseen] } } };
  }
}
