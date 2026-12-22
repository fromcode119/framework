import { IEntityRecordRef } from '@core/services/entity-records/interfaces/entity-record-ref.interface';
import { IEntityRecordAction } from '@core/services/entity-records/interfaces/entity-record-action.interface';
import { IEntityRecordItem } from '@core/services/entity-records/interfaces/entity-record-item.interface';
import { IEntityRecordGroup } from '@core/services/entity-records/interfaces/entity-record-group.interface';
import { IEntityRecordProviderError } from '@core/services/entity-records/interfaces/entity-record-provider-error.interface';

/** The aggregated result for one person reference. */
export interface IEntityRecordsResult {
  ref: IEntityRecordRef;
  items: IEntityRecordItem[];
  groups: IEntityRecordGroup[];
  /** What can be started from the subject, from every provider that answered for it. */
  actions: IEntityRecordAction[];
  providers: string[];
  /** The parts of the providers that were asked, records or none: a part nobody here provides is absent. */
  parts: string[];
  errors: IEntityRecordProviderError[];
}
