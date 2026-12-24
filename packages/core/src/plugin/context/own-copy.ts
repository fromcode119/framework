import { SystemApiPaths } from '@core/constants/system-api-paths.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { IOwnCopyAnswer } from '@core/tenant/own-copy/interfaces/own-copy-answer.interface';
import { IOwnCopyExtension } from '@core/tenant/own-copy/interfaces/own-copy-extension.interface';
import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';
import { IOwnCopyState } from '@core/tenant/own-copy/interfaces/own-copy-state.interface';
import { OwnCopyDesk } from '@core/tenant/own-copy/own-copy-desk';
import { OwnCopyRecord } from '@core/tenant/own-copy/own-copy-record';
import { ContextSecurityProxy } from '@core/plugin/context/utils';
import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';

/** The part of `context.tenants` that hands a sold site over to its buyer. */
export class OwnCopyContextProxy {
  /** Declared by an extension that hands sites over, or lets their buyer take one; approved like any other. */
  static readonly CAPABILITY = 'sites:own-copy';

  static create(manager: IPluginManagerInterface, security?: Pick<ReturnType<typeof ContextSecurityProxy.createSecurityHelpers>, 'hasCapability' | 'handleViolation'>) {
    const desk = new OwnCopyDesk(manager);
    const allowed = (): void => {
      if (security?.hasCapability(OwnCopyContextProxy.CAPABILITY)) return;
      security?.handleViolation(OwnCopyContextProxy.CAPABILITY);
      throw new Error(`This needs the "${OwnCopyContextProxy.CAPABILITY}" capability.`);
    };
    return {
      ownCopyExtensions: async (workspaceId: string): Promise<IOwnCopyExtension[]> => {
        allowed();
        return desk.extensions(OwnCopyContextProxy.here(), workspaceId);
      },
      handOverCopy: async (workspaceId: string, order: IOwnCopyOrder): Promise<IOwnCopyAnswer> => {
        allowed();
        return OwnCopyContextProxy.answer(await desk.handOver(OwnCopyContextProxy.here(), workspaceId, order));
      },
      ownCopy: async (): Promise<IOwnCopyAnswer> => OwnCopyContextProxy.answer(await desk.state(OwnCopyContextProxy.here())),
      /** For the person signed in to the workspace, on their own request: never from a timer or for a visitor. */
      ownCopyLink: async (): Promise<string | null> => {
        allowed();
        if (!RequestContextUtils.getSessionUserId()) return null;
        const workspaceId = OwnCopyContextProxy.here();
        const record = new OwnCopyRecord(manager.db, workspaceId);
        if ((await record.state()).status !== OwnCopyStatus.READY) return null;
        return `${SystemApiPaths.ALL.SYSTEM.OWN_COPY}/${encodeURIComponent(workspaceId)}?key=${await record.openLink()}`;
      },
    };
  }

  private static answer(state: IOwnCopyState): IOwnCopyAnswer {
    return { ...state, status: String(state.status.value) };
  }

  /** The site or workspace the call is made in; there is nothing to hand over without one. */
  private static here(): string {
    const tenantId = RequestContextUtils.getTenantId();
    if (!tenantId) throw new Error('No site is bound to this request.');
    return tenantId;
  }
}
