import { FeatureAudienceKind } from '@core/features/enums/feature-audience-kind.enum';
import { IFeatureAudienceRecord } from '@core/features/interfaces/feature-audience-record.interface';

/** Who a feature is open to. Anything that cannot be read is nobody: a damaged rule closes, it never opens. */
export class FeatureAudience {
  static readonly NOBODY = new FeatureAudience(FeatureAudienceKind.NOBODY, []);
  static readonly EVERYONE = new FeatureAudience(FeatureAudienceKind.EVERYONE, []);

  private constructor(readonly kind: FeatureAudienceKind, readonly members: readonly string[]) {}

  /** From a stored row or a request: an object, or its JSON text. */
  static from(value: unknown): FeatureAudience {
    const record = FeatureAudience.record(value);
    const kind = FeatureAudienceKind.of(record?.kind);
    if (!kind || kind === FeatureAudienceKind.NOBODY) return FeatureAudience.NOBODY;
    if (kind === FeatureAudienceKind.EVERYONE) return FeatureAudience.EVERYONE;
    const members = Array.isArray(record?.members) ? record.members.map((member) => String(member ?? '').trim()).filter(Boolean) : [];
    return new FeatureAudience(kind, [...new Set(members)]);
  }

  /** Open to one half of everybody while comparison `id` runs. */
  static comparison(id: string): FeatureAudience {
    return new FeatureAudience(FeatureAudienceKind.COMPARISON, [id]);
  }

  /** Chosen people with nobody chosen, a role without one or a share that is not a part is an unfinished choice. */
  get isComplete(): boolean {
    if (this.kind === FeatureAudienceKind.PEOPLE) return this.members.length > 0;
    if (this.kind === FeatureAudienceKind.SHARE) return this.members.length === 1 && this.percent > 0;
    return this.kind === FeatureAudienceKind.EVERYONE || this.kind === FeatureAudienceKind.NOBODY || this.members.length === 1;
  }

  /** How many of every hundred people a share is; 0 for anything else, and for a figure that is not a part. */
  get percent(): number {
    const percent = this.kind === FeatureAudienceKind.SHARE ? Number(this.members[0]) : 0;
    return Number.isInteger(percent) && percent > 0 && percent < 100 ? percent : 0;
  }

  equals(other: FeatureAudience): boolean {
    return this.kind === other.kind && [...this.members].sort().join('\n') === [...other.members].sort().join('\n');
  }

  toRecord(): IFeatureAudienceRecord {
    return { kind: String(this.kind.value), members: [...this.members] };
  }

  private static record(value: unknown): Record<string, unknown> | null {
    if (value && Object(value) === value) return value as Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(String(value ?? ''));
      return parsed && Object(parsed) === parsed ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}
