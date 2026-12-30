import { Request, Response } from 'express';
import { TypeUtils, CoercionUtils } from '@fromcode119/core';
import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';
import { CheckpointReason } from '@ai/admin-assistant-runtime/enums/checkpoint-reason.enum';
import { AssistantConversation } from '@ai/api/forge/assistant-conversation';
import { IControllerDeps } from '@ai/api/helpers/interfaces/controller-deps.interface';

/** One message to the assistant: answered by the model, and kept in the conversation with what it proposed. */
export class AssistantChatHandler {
  static async handle(req: Request, res: Response, deps: IControllerDeps): Promise<Response> {
    const startedAt = Date.now();
    try {
      const body = deps.payloadService.normalizeLegacyAssistantChatPayload(req.body || {});
      const usedLegacyContract = deps.payloadService.isLegacyAssistantChatPayload(req.body || {});
      if (usedLegacyContract) deps.setAssistantDeprecationHeaders(res, '/api/forge/admin/assistant/chat');
      (req as any).body = body;
      const validationError = deps.payloadService.validateAssistantChatPayload(body);
      if (validationError) return res.status(400).json({ error: validationError });

      const message = CoercionUtils.toString(body.message);
      const sessionId = deps.sessions.normalizeSessionId(body.sessionId);
      const session = sessionId ? await deps.sessions.load(sessionId) : null;
      const saved = deps.sessions.normalizeHistory(session?.history);
      // The saved conversation knows what became of each proposal; what a caller sends along does not.
      const history = saved.length ? saved : deps.sessions.normalizeHistory(body.history);

      const { client, provider } = await deps.resolveAssistantClientFromRequest(req);
      if (!client) {
        return res.status(400).json({ error: 'The assistant is not configured.', reason: AssistantFailureReason.NOT_CONNECTED });
      }

      const checkpoint = deps.normalizeAssistantCheckpoint(body.checkpoint || session?.lastCheckpoint);
      const agentMode = CoercionUtils.toString(body.agentMode) || 'advanced';
      const skillId = CoercionUtils.toKey(body.skillId) || CoercionUtils.toKey(session?.skillId) || 'general';
      const tools = Array.isArray(body.tools) ? body.tools : [];
      const result = await deps.createAssistantRuntime(req, client).chat({
        message, provider, agentMode, skillId, sessionId, checkpoint,
        history: AssistantConversation.forModel(history),
        maxDurationMs: Number(body.maxDurationMs) || undefined,
        allowedTools: tools,
        locale: CoercionUtils.toString(req.body?.locale),
        continueFrom: TypeUtils.parseBoolean(body.continueFrom) === true
          || checkpoint?.reason === CheckpointReason.CLARIFICATION_NEEDED || checkpoint?.reason === CheckpointReason.LOOP_RECOVERY,
      });

      const changes = AssistantConversation.proposed(result.actions);
      if (sessionId) {
        await deps.sessions.exclusively(sessionId, async () => {
          const kept = deps.sessions.normalizeHistory((await deps.sessions.load(sessionId))?.history);
          const next = [...(kept.length ? kept : history), { role: AssistantRole.USER, content: message }, { role: AssistantRole.ASSISTANT, content: result.message, changes, screen: result.screen }];
          await deps.sessions.save(sessionId, {
            id: sessionId,
            title: CoercionUtils.toString(session?.title) || deps.sessions.summarizeTitle(next),
            updatedAt: Date.now(),
            provider, model: result.model, agentMode, skillId, tools,
            history: next,
            lastCheckpoint: result.checkpoint || null,
          });
        });
      }

      await deps.emitAssistantTelemetry('chat.success', {
        provider, sessionId: sessionId || null, usedLegacyContract, agentMode, iterations: result.iterations, actions: changes.length, durationMs: Date.now() - startedAt,
      });
      return res.json({ ...result, changes, provider, sessionId: sessionId || result.sessionId });
    } catch (e: any) {
      const error = CoercionUtils.toString(e?.message) || 'Assistant request failed';
      await deps.emitAssistantTelemetry('chat.failed', { error, durationMs: Date.now() - startedAt, provider_model_error_rate: 1 });
      // 502: the provider answered badly, not this api.
      return res.status(502).json({ error, reason: AssistantFailureReason.of(error) });
    }
  }
}
