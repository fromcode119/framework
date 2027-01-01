import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * Who a feature is open to. People and roles are the platform's own; a group is one an extension answers for. A
 * share is a part of everybody, picked at random; a comparison shows it to one half and counts what both do.
 */
export class FeatureAudienceKind extends Enum {
  static readonly NOBODY = new FeatureAudienceKind('nobody');
  static readonly PEOPLE = new FeatureAudienceKind('people');
  static readonly ROLE = new FeatureAudienceKind('role');
  static readonly GROUP = new FeatureAudienceKind('group');
  static readonly SHARE = new FeatureAudienceKind('share');
  static readonly COMPARISON = new FeatureAudienceKind('comparison');
  static readonly EVERYONE = new FeatureAudienceKind('everyone');

  private constructor(value: string) {
    super(value);
  }

  /** The member a stored or sent value names; null for anything else, which callers treat as closed. */
  static of(value: unknown): FeatureAudienceKind | null {
    if (value instanceof FeatureAudienceKind) return value;
    return (FeatureAudienceKind.fromValue(String(value ?? '').trim().toLowerCase()) as FeatureAudienceKind | undefined) ?? null;
  }
}
