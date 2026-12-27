import { Enum } from '@fromcode119/react-class-components/lang';

/** Why a stored erasure choice was not applied. The value is the last segment of its dictionary key. */
export class PersonalDataPolicyProblemKind extends Enum {
  /** The dataset's owner no longer supports the strategy that was chosen. */
  static readonly NOT_OFFERED = new PersonalDataPolicyProblemKind('notOffered');
  /** The choice was to keep the data, with no legal basis stated. */
  static readonly NO_LEGAL_BASIS = new PersonalDataPolicyProblemKind('noLegalBasis');
}
