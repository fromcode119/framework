import { ISlotComponent } from '@react/interfaces/slot-component.interface';
import { FrameworkShareFileSource } from '@react/account/framework-share-file-source';
import { AccountFileSourceRegistry } from '@react/account/account-file-source-registry';
import { IAccountFileBlock } from '@react/account/interfaces/account-file-block.interface';
import { IAccountFileSourceContext } from '@react/account/interfaces/account-file-source-context.interface';
import { IAccountOverviewStatContext } from '@react/account/interfaces/account-overview-stat-context.interface';
import { IAccountSummaries } from '@react/account/interfaces/account-summaries.interface';

/** How many files the person has, across every registered source: what the menu says about the Files section. */
export class AccountFilesSummary {
  /** Null when a source failed and no other has a file: whether there are any is then not known. */
  static async load(sources: ISlotComponent[] | undefined, context: IAccountOverviewStatContext): Promise<IAccountSummaries | null> {
    const { blocks, failedKeys } = await AccountFileSourceRegistry.loadAll(AccountFilesSummary.all(sources), AccountFilesSummary.fileContext(context));
    return !blocks.length && failedKeys.length ? null : AccountFilesSummary.of(blocks);
  }

  /** From what the page came with; null when it came without some source's files. */
  static read(sources: ISlotComponent[] | undefined, context: IAccountOverviewStatContext): IAccountSummaries | null {
    const blocks = AccountFileSourceRegistry.readAll(AccountFilesSummary.all(sources), AccountFilesSummary.fileContext(context));
    return blocks && AccountFilesSummary.of(blocks);
  }

  /** The framework's own shares, contributed exactly like a plugin's. */
  static all(sources: ISlotComponent[] | undefined): ISlotComponent[] {
    return [{ component: FrameworkShareFileSource, pluginSlug: 'framework' } as unknown as ISlotComponent, ...(sources || [])];
  }

  private static of(blocks: IAccountFileBlock[]): IAccountSummaries {
    const count = blocks.flatMap((block) => block.groups).reduce((sum, group) => sum + group.files.length, 0);
    return { sections: { files: { count, empty: count === 0 } } };
  }

  private static fileContext(context: IAccountOverviewStatContext): IAccountFileSourceContext {
    // A count shows no date, so the zone is the one a page is first drawn in.
    return { namespace: context.namespace, api: context.api, t: (key, vars) => context.t(key, vars as any), record: context.record, timeZone: 'UTC' };
  }
}
