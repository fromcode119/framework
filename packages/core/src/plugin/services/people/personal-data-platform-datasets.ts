import type { IPersonalDataDataset } from '@core/plugin/services/interfaces/personal-data-dataset.interface';
import { PersonalDataDatasetKey } from '@core/plugin/services/people/enums/personal-data-dataset-key.enum';
import { PersonalDataStrategy } from '@core/plugin/services/people/enums/personal-data-strategy.enum';

/**
 * The datasets the framework holds, as DESCRIPTORS a compliance plugin can report on.
 *
 * Each declares only the strategies it can honestly honour. `audit-log` offers no `delete`: it is
 * the security record and this platform's EU AI Act Art. 12 store, and a row removed from it is
 * evidence destroyed. `sessions` offers no `anonymise`: an anonymised session is still a live
 * credential.
 *
 * ORDER MATTERS: an erasure walks this list, and `account` and `sign-in-records` read the memberships
 * that `roles` deletes, so both come before it.
 */
export class PersonalDataPlatformDatasets {
  private static readonly DELETE = PersonalDataStrategy.DELETE.value;
  private static readonly ANONYMISE = PersonalDataStrategy.ANONYMISE.value;
  private static readonly RETAIN = PersonalDataStrategy.RETAIN.value;

  static list(): IPersonalDataDataset[] {
    return [
      { key: PersonalDataDatasetKey.ACCOUNT.value, label: 'Platform account', fields: ['email', 'username', 'firstName', 'lastName'],
        strategies: [PersonalDataPlatformDatasets.ANONYMISE, PersonalDataPlatformDatasets.RETAIN],
        defaultStrategy: PersonalDataPlatformDatasets.ANONYMISE },
      { key: PersonalDataDatasetKey.PERSON.value, label: 'Person record, addresses, relationships and person fields', fields: ['email', 'phone', 'firstName', 'lastName', 'address', 'personFields'],
        strategies: [PersonalDataPlatformDatasets.DELETE, PersonalDataPlatformDatasets.ANONYMISE],
        defaultStrategy: PersonalDataPlatformDatasets.DELETE },
      { key: PersonalDataDatasetKey.SESSIONS.value, label: 'Sign-in sessions', fields: ['ipAddress', 'userAgent'],
        strategies: [PersonalDataPlatformDatasets.DELETE], defaultStrategy: PersonalDataPlatformDatasets.DELETE },
      { key: PersonalDataDatasetKey.SIGN_IN.value, label: 'Sign-in records: tokens, attempt counters, second factors', fields: ['email', 'ipAddress', 'passwordHistory', 'secondFactor'],
        strategies: [PersonalDataPlatformDatasets.DELETE], defaultStrategy: PersonalDataPlatformDatasets.DELETE },
      { key: PersonalDataDatasetKey.ROLES.value, label: 'Site membership and roles', fields: ['roles'],
        strategies: [PersonalDataPlatformDatasets.DELETE], defaultStrategy: PersonalDataPlatformDatasets.DELETE },
      { key: PersonalDataDatasetKey.RECORD_VERSIONS.value, label: 'Edit history of the subject\'s own records', fields: ['versionData'],
        strategies: [PersonalDataPlatformDatasets.DELETE], defaultStrategy: PersonalDataPlatformDatasets.DELETE },
      { key: PersonalDataDatasetKey.AUDIT_LOG.value, label: 'Audit trail', fields: ['metadata.userId', 'metadata.email', 'metadata.ip'],
        strategies: [PersonalDataPlatformDatasets.ANONYMISE, PersonalDataPlatformDatasets.RETAIN],
        defaultStrategy: PersonalDataPlatformDatasets.ANONYMISE },
      { key: PersonalDataDatasetKey.SYSTEM_LOG.value, label: 'System log', fields: ['context.userId', 'context.email', 'context.ip', 'message'],
        strategies: [PersonalDataPlatformDatasets.ANONYMISE, PersonalDataPlatformDatasets.RETAIN],
        defaultStrategy: PersonalDataPlatformDatasets.ANONYMISE },
      { key: PersonalDataDatasetKey.EMAIL_LOG.value, label: 'Emails sent to the subject', fields: ['toAddress', 'subject', 'html', 'text'],
        strategies: [PersonalDataPlatformDatasets.DELETE, PersonalDataPlatformDatasets.RETAIN], defaultStrategy: PersonalDataPlatformDatasets.DELETE },
    ];
  }
}
