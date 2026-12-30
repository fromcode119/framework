import express from 'express';

import { AssistantController } from '@ai/api/controller';
import { AssistantMcpSourceService } from '@ai/api/forge/assistant-mcp-source-service';
import { AssistantRouteConstants } from '@ai/api/constants/assistant-route.constants';
import { IAssistantRoutesContext } from '@ai/api/interfaces/assistant-routes-context.interface';

/**
 * Register Assistant API routes
 * Called by AI extension's onInit() hook
 */
export class AssistantRouter {
  private static readonly R = AssistantRouteConstants.SEGMENTS;

  static create(context: IAssistantRoutesContext): express.Router {
  const { manager, themeManager, auth, restController, settings, pages } = context;
  const router = express.Router();
  const controller = new AssistantController(manager, themeManager, restController, auth, settings, pages, context.mcp);

  // Push the assistant's tools into the framework MCP registry as a lazy per-request source, so the
  // token-authenticated /mcp surface lists the same tools the in-process assistant uses.
  AssistantMcpSourceService.register(context.mcp, controller.runtimeFactory, controller.managementTools);

  router.post(AssistantRouter.R.ADMIN_ASSISTANT_CHAT, AssistantRouter.personOnly, auth.requirePermission('content:read'), (req, res) => controller.assistantChat(req, res));
  router.get(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS, auth.requirePermission('content:read'), (req, res) => controller.assistantSessions(req, res));
  router.get(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS_ID, auth.requirePermission('content:read'), (req, res) => controller.assistantSession(req, res));
  router.post(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS_ID_FORK, auth.requirePermission('content:read'), (req, res) => controller.forkAssistantSession(req, res));
  router.delete(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS_ID, auth.requirePermission('content:write'), (req, res) => controller.deleteAssistantSession(req, res));
  router.get(AssistantRouter.R.ADMIN_ASSISTANT_PAGE, auth.requirePermission('content:read'), (req, res) => controller.assistantPage(req, res));
  router.get(AssistantRouter.R.ADMIN_ASSISTANT_SKILLS, auth.requirePermission('content:read'), (req, res) => controller.assistantSkills(req, res));
  router.get(AssistantRouter.R.ADMIN_ASSISTANT_TOOLS, auth.requirePermission('content:read'), (req, res) => controller.assistantTools(req, res));
  router.post(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS_ID_CHANGE, AssistantRouter.personOnly, auth.requirePermission('content:write'), (req, res) => controller.decideAssistantChange(req, res));
  router.post(AssistantRouter.R.ADMIN_ASSISTANT_ACTIONS_EXECUTE, AssistantRouter.personOnly, auth.requirePermission('content:write'), (req, res) => controller.executeAssistantActions(req, res));
  router.post(AssistantRouter.R.ADMIN_ASSISTANT_SESSIONS_ID_CONTINUE, AssistantRouter.personOnly, auth.requirePermission('content:read'), (req, res) => controller.continueAssistantSession(req, res));

  // Legacy compatibility route (kept for one release cycle).
  router.post(AssistantRouter.R.ADMIN_ASSISTANT_EXECUTE_LEGACY, AssistantRouter.personOnly, auth.requirePermission('content:write'), (req, res) => controller.executeAssistantLegacy(req, res));

  return router;
  }

  /** A key acts within its own list of tools, over MCP. Here it would act through the assistant, past that list. */
  private static personOnly(req: express.Request, res: express.Response, next: express.NextFunction): void {
    if ((req as any).user?.isApiKey === true) {
      res.status(403).json({ error: 'Only a person signed in to the console can use the assistant.' });
      return;
    }
    next();
  }
}
