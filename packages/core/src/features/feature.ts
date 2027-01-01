import { FeatureOwnerKind } from '@core/features/enums/feature-owner-kind.enum';
import { FeatureAudience } from '@core/features/feature-audience';
import { IFeatureDeclaration } from '@core/features/interfaces/feature-declaration.interface';

/** A declared feature together with its owner, which the platform names and the declaration cannot. */
export class Feature {
  private static readonly KEY = /^[a-z0-9][a-z0-9-]*$/;

  private constructor(
    readonly id: string,
    readonly ownerKind: FeatureOwnerKind,
    readonly ownerSlug: string,
    readonly ownerName: string,
    readonly declaration: IFeatureDeclaration,
  ) {}

  static idOf(ownerKind: FeatureOwnerKind, ownerSlug: string, key: string): string {
    return `${ownerKind.value}:${ownerSlug}:${key}`;
  }

  /** The features a manifest declares; an entry without a usable key or a name is not one. */
  static declaredBy(ownerKind: FeatureOwnerKind, ownerSlug: string, ownerName: string, declared: unknown): Feature[] {
    const found = new Map<string, Feature>();
    for (const entry of (Array.isArray(declared) ? declared : []) as IFeatureDeclaration[]) {
      const key = String(entry?.key ?? '').trim();
      if (!Feature.KEY.test(key) || !entry.name) continue;
      const id = Feature.idOf(ownerKind, ownerSlug, key);
      if (!found.has(id)) found.set(id, new Feature(id, ownerKind, ownerSlug, ownerName, { ...entry, key }));
    }
    return [...found.values()];
  }

  /** Who sees it where nobody has chosen. A starting word that is not one of the two closes it. */
  get start(): FeatureAudience {
    const starts = this.declaration.starts;
    return starts === undefined || starts === 'everyone' ? FeatureAudience.EVERYONE : FeatureAudience.NOBODY;
  }

  get blocks(): string[] {
    return Array.isArray(this.declaration.blocks) ? this.declaration.blocks.map((type) => String(type ?? '').trim()).filter(Boolean) : [];
  }
}
