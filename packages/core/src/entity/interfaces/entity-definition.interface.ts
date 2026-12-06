import { ICollection } from '@core/collections/interfaces/collection.interface';
import { IEntityInputAlias } from '@core/entity/interfaces/entity-input-alias.interface';
import { IEntityIndex } from '@core/entity/interfaces/entity-index.interface';
import { IEntityDerivedField } from '@core/entity/interfaces/entity-derived-field.interface';
import { IEntityApiOptions } from '@core/entity/interfaces/entity-api-options.interface';
import { IEntityAdminLayout } from '@core/entity/interfaces/entity-admin-layout.interface';

export interface IEntityDefinition extends ICollection {
  indexes?: IEntityIndex[];
  inputAliases?: IEntityInputAlias[];
  derivedFields?: IEntityDerivedField[];
  api?: IEntityApiOptions;
  adminLayout?: IEntityAdminLayout;
}
