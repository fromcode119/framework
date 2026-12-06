import { ICollection } from '@core/collections/interfaces/collection.interface';
import { IEntityParseOptions } from '@core/entity/interfaces/entity-parse-options.interface';
import { IEntityParseResult } from '@core/entity/interfaces/entity-parse-result.interface';

/**
 * The `context.entities` surface of {@link PluginContext}.
 *
 * Extracted from an anonymous inline object type: a plugin-facing CONTRACT deserves a name it can be
 * referenced by, and 25 of these inline in one class put the file at 366 lines.
 */
export interface IPluginContextEntities {
  parse(collection: ICollection, input: Record<string, unknown>, options?: IEntityParseOptions): IEntityParseResult;
  clean(collection: ICollection, input: Record<string, unknown>, options?: IEntityParseOptions): Record<string, unknown>;
}
