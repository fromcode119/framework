import { CoreServices } from '@core/services/core-services';
import { ICollection } from '@core/collections/interfaces/collection.interface';
import { IEntityParseOptions } from '@core/entity/interfaces/entity-parse-options.interface';
import { IEntityParseResult } from '@core/entity/interfaces/entity-parse-result.interface';

export class EntitiesContextProxy {
  static createEntitiesProxy(): {
    parse(collection: ICollection, input: Record<string, unknown>, options?: IEntityParseOptions): IEntityParseResult;
    clean(collection: ICollection, input: Record<string, unknown>, options?: IEntityParseOptions): Record<string, unknown>;
  } {
    return {
      parse: (collection, input, options) => CoreServices.getInstance().entityValueParser.parseCollectionInput(collection, input, options),
      clean: (collection, input, options) => CoreServices.getInstance().entityValueParser.cleanCollectionInput(collection, input, options),
    };
  }
}
