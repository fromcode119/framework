import { SystemApiPaths } from '@core/constants/system-api-paths.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { IOwnCopyAnswer } from '@core/tenant/own-copy/interfaces/own-copy-answer.interface';
import { IOwnCopyExtension } from '@core/tenant/own-copy/interfaces/own-copy-extension.interface';
import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';
import { IOwnCopyState } from '@core/tenant/own-copy/interfaces/own-copy-state.interface';
import { OwnCopyDesk } from '@core/tenant/own-copy/own-copy-desk';
import { OwnCopyRecord } from '@core/tenant/own-copy/own-copy-record';
import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';

/** The part of `context.tenants` that hands a sold site over to its buyer. */
export class OwnCopyContextProxy {
  static create(manager: IPluginManagerInterface) {
    const desk = new OwnCopyDesk(manager);
    return {
      ownCopyExtensions: async (workspaceId: string): Promise<IOwnCopyExtension[]> => desk.extensions(OwnCopyContextProxy.here(), workspaceId),
      handOverCopy: async (workspaceId: string, order: IOwnCopyOrder): Promise<IOwnCopyAnswer> =>
        OwnCopyContextProxy.answer(await desk.handOver(OwnCopyContextProxy.here(), workspaceId, order)),
      ownCopy: async (): Promise<IOwnCopyAnswer> => OwnCopyContextProxy.answer(await desk.state(OwnCopyContextProxy.here())),
      ownCopyLink: async (): Promise<string | null> => {
        const workspaceId = OwnCopyContextProxy.here();
        const record = new OwnCopyRecord(manager.db, workspaceId);
        if ((await record.state()).status !== OwnCopyStatus.READY) return null;
        return `${SystemApiPaths.ALL.SYSTEM.OWN_COPY}/${encodeURIComponent(workspaceId)}/${await record.openLink()}`;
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
