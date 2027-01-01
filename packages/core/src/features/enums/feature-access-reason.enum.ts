import { Enum } from '@fromcode119/react-class-components/lang';

/** Why a person does or does not see a feature, for the console to say in words. */
export class FeatureAccessReason extends Enum {
  static readonly EVERYONE = new FeatureAccessReason('everyone');
  static readonly NOBODY = new FeatureAccessReason('nobody');
  static readonly CHOSEN = new FeatureAccessReason('chosen');
  static readonly NOT_CHOSEN = new FeatureAccessReason('notChosen');
  static readonly HAS_ROLE = new FeatureAccessReason('hasRole');
  static readonly NO_ROLE = new FeatureAccessReason('noRole');
  static readonly IN_GROUP = new FeatureAccessReason('inGroup');
  static readonly NOT_IN_GROUP = new FeatureAccessReason('notInGroup');
  /** The extension that answers for the group is not running here. */
  static readonly GROUP_GONE = new FeatureAccessReason('groupGone');
  /** Which part of everybody the person falls in, for a share and for a comparison. */
  static readonly IN_SHARE = new FeatureAccessReason('inShare');
  static readonly NOT_IN_SHARE = new FeatureAccessReason('notInShare');
  static readonly SIGNED_OUT = new FeatureAccessReason('signedOut');

  private constructor(value: string) {
    super(value);
  }
}
