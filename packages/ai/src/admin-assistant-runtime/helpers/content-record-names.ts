import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';
import { RuntimeMiscHelpers } from '@ai/admin-assistant-runtime/helpers/runtime-misc-helpers';
import { AssistantRuntimeCapabilities } from '@ai/admin-assistant-runtime/assistant-runtime-capabilities';

/** A person says a record's name and a caller guesses its address from it, so a miss answers with the names there are. */
export class ContentRecordNames {
  /** How many records are named to a caller whose guess found none. */
  private static readonly NAMED = 60;

  static async of(options: IAdminAssistantRuntimeOptions, collection: IAssistantCollectionContext, context: Record<string, any>): Promise<Array<{ id: string | number; name?: string }>> {
    if (!AssistantRuntimeCapabilities.canListContent(options)) return [];
    const { docs } = await AssistantRuntimeCapabilities.listContent(options, collection, { limit: ContentRecordNames.NAMED, offset: 0, context });
    const primaryKey = String(collection.raw?.primaryKey || 'id');
    return docs.filter((doc: any) => !RuntimeMiscHelpers.isInternalAssistantSessionRecord(collection.slug, doc))
      .map((doc: any) => ({ id: doc[primaryKey], name: RuntimeMiscHelpers.resolveRecordPreviewTitle(doc) }));
  }
}
