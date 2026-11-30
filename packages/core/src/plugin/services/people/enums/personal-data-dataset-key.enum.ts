import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * The datasets the FRAMEWORK itself holds about a person.
 *
 * Declared once, because the same keys were spelled as bare strings in the descriptor list and
 * again in two switches, and a key that agrees in one place and not the others is a dataset an
 * operator can configure and an erasure never reaches — silently, since a `switch` with no matching
 * `case` simply does nothing.
 *
 * Plugins do NOT appear here: they declare their own datasets at runtime through the registry, and
 * the framework may not name them.
 */
export class PersonalDataDatasetKey extends Enum {
  static readonly ACCOUNT = new PersonalDataDatasetKey('account');
  static readonly PERSON = new PersonalDataDatasetKey('person');
  static readonly SESSIONS = new PersonalDataDatasetKey('sessions');
  /** What signing in keeps beside the account: verification and reset tokens, throttles, second factors, API tokens. */
  static readonly SIGN_IN = new PersonalDataDatasetKey('sign-in-records');
  static readonly ROLES = new PersonalDataDatasetKey('roles');
  static readonly RECORD_VERSIONS = new PersonalDataDatasetKey('record-versions');
  static readonly AUDIT_LOG = new PersonalDataDatasetKey('audit-log');
  static readonly SYSTEM_LOG = new PersonalDataDatasetKey('system-log');
  /** Every email the platform sent to the person: one row per recipient, so each row is theirs alone. */
  static readonly EMAIL_LOG = new PersonalDataDatasetKey('email-log');

  private constructor(value: string) {
    super(value);
  }
}
