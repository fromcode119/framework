import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';

/** What the two halves of a comparison are called: the extension's own names, or "without it" and "with it". */
export class FeatureVariantText {
  static readonly SIDES = ['without', 'with'] as const;

  static of(feature: Pick<IConsoleFeature, 'variants'>, side: (typeof FeatureVariantText.SIDES)[number]): string {
    return feature.variants[side] || AdminI18n.t(`settings.features.${side}`);
  }

  /** A sentence about one half: quoting its name, or said plainly where it has none. */
  static say(feature: Pick<IConsoleFeature, 'variants'>, side: (typeof FeatureVariantText.SIDES)[number], key: string): string {
    const name = feature.variants[side];
    return name ? AdminI18n.t(`settings.features.${key}.named`, { name }) : AdminI18n.t(`settings.features.${key}.${side}`);
  }
}
