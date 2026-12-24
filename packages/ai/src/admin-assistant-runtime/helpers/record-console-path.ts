import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';

/** Where a record opens in the console, below its base path. */
export class RecordConsolePath {
  static of(collection: IAssistantCollectionContext, id: string | number): string {
    return `/${collection.pluginSlug}/${collection.shortSlug || collection.slug}/${id}`;
  }
}
