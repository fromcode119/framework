import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { AdminServices } from '@/lib/admin-services';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Utility class for collection list view rendering operations.
 * Handles relationship field display and scalar value extraction.
 */
export class CollectionListUtils {
  static readonly BOOLEAN_FIELD_NAMES = new Set([
    'active',
    'enabled',
    'disabled',
    'verified',
    'published',
    'featured',
    'visible',
    'archived',
    'approved',
    'completed',
    'default',
    'required'
  ]);

  static areStringArraysEqual(left: string[], right: string[]): boolean {
    if (left === right) return true;
    if (left.length !== right.length) return false;
    return left.every((value, index) => value === right[index]);
  }

  static areStringRecordMapsEqual(left: Record<string, string>, right: Record<string, string>): boolean {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (!CollectionListUtils.areStringArraysEqual([...leftKeys].sort(), [...rightKeys].sort())) {
      return false;
    }

    return leftKeys.every((key) => left[key] === right[key]);
  }

  static parsePageQueryValue(value: string | null): number {
    const parsed = Number.parseInt(String(value || '').trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }

  static prettifyColumnName(value: string): string {
    return value
      .replace(/([A-Z])/g, ' $1')
      .replace(/-/g, ' ')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^./, (str) => str.toUpperCase());
  }

  static resolveCollectionLabel(collection: any, fallbackSlug: string): string {
    const displayName = String(collection?.displayName || collection?.name || '').trim();
    if (displayName) return displayName;
    return CollectionListUtils.prettifyColumnName(String(fallbackSlug || '').trim() || AdminI18n.t('collection.list.records'));
  }

  /**
   * One record's name, for "New …" and "Create …". A collection that declares it (`labels.singular` or
   * `admin.singularLabel`, as the recent-edits list already reads) is taken at its word; only an undeclared
   * one is guessed from the plural, and the guess cannot know that "Warehouses" is not "Warehous" + "es".
   */
  static resolveCollectionSingularLabel(collection: any, fallbackSlug: string): string {
    const declared = String(collection?.labels?.singular || collection?.admin?.singularLabel || '').trim();
    if (declared) return declared;
    const label = CollectionListUtils.resolveCollectionLabel(collection, fallbackSlug);
    if (/ies$/i.test(label)) return label.replace(/ies$/i, 'y');
    // "Statuses" and "Classes" lose "es"; "Courses", "Licenses" and "Warehouses" lose only the "s".
    if (/(ss|us|is)es$/i.test(label)) return label.replace(/es$/i, '');
    if (/s$/i.test(label) && !/ss$/i.test(label)) return label.replace(/s$/i, '');
    return label;
  }

  static resolveCollectionSearchPlaceholder(collection: any, fallbackSlug: string): string {
    const label = CollectionListUtils.resolveCollectionLabel(collection, fallbackSlug);
    return AdminI18n.t('collection.list.searchPlaceholder', { name: label.toLowerCase(), label });
  }


  static resolveBooleanBadge(fieldName: string, fieldLabel: string, raw: unknown): null | { variant: BadgeVariant; label: string } {
    const value = CollectionListUtils.toBooleanValue(raw);
    if (value === null) return null;

    // The field NAME as well as the label: a translated label ("Активен") no longer spells the word, and
    // matching the label alone turned every such column into a plain yes/no.
    const names = [fieldName, fieldLabel].map((name) => String(name || '').trim().toLowerCase());
    const normalizedField = ['active', 'enabled', 'verified', 'published'].find((word) => names.includes(word)) ?? names[1];
    if (normalizedField === 'active') {
      return { variant: value ? BadgeVariant.SUCCESS : BadgeVariant.GRAY, label: AdminI18n.t(value ? 'common.active' : 'common.inactive') };
    }
    if (normalizedField === 'enabled') {
      return { variant: value ? BadgeVariant.SUCCESS : BadgeVariant.GRAY, label: AdminI18n.t(value ? 'common.enabled' : 'common.disabled') };
    }
    if (normalizedField === 'verified') {
      return { variant: value ? BadgeVariant.SUCCESS : BadgeVariant.GRAY, label: AdminI18n.t(value ? 'common.verified' : 'common.unverified') };
    }
    if (normalizedField === 'published') {
      return { variant: value ? BadgeVariant.SUCCESS : BadgeVariant.GRAY, label: AdminI18n.t(value ? 'common.published' : 'common.draft') };
    }

    return { variant: value ? BadgeVariant.SUCCESS : BadgeVariant.GRAY, label: AdminI18n.t(value ? 'common.yes' : 'common.no') };
  }

  static shouldRenderBooleanBadge(field: any, fieldName: string, fieldLabel: string, raw: unknown): boolean {
    if (field?.type === 'boolean' || field?.type === 'checkbox') return true;
    if (typeof raw === 'boolean') return true;

    const value = CollectionListUtils.toBooleanValue(raw);
    if (value === null) return false;

    const normalizedFieldName = String(fieldName || '').trim().toLowerCase();
    const normalizedFieldLabel = String(fieldLabel || '').trim().toLowerCase();
    return CollectionListUtils.BOOLEAN_FIELD_NAMES.has(normalizedFieldName)
      || CollectionListUtils.BOOLEAN_FIELD_NAMES.has(normalizedFieldLabel);
  }

  static toBooleanValue(raw: unknown): boolean | null {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') {
      if (raw === 1 || raw === 1.0) return true;
      if (raw === 0 || raw === 0.0) return false;
      return null;
    }
    const normalized = String(raw ?? '').trim().toLowerCase();
    if (!normalized) return null;
    if (normalized === '1.0') return true;
    if (normalized === '0.0') return false;
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    return null;
  }

  static formatCellValue(raw: unknown): string {
    const loc = AdminServices.getInstance().localization;
    if (raw === null || raw === undefined || raw === '') return '-';
    if (typeof raw === 'string') {
      const parsed = loc.tryParseLocaleJson(raw);
      if (parsed && loc.isLocaleMap(parsed)) return loc.resolveAnyString(parsed) || '-';
      return raw;
    }
    if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
    if (Array.isArray(raw)) {
      if (!raw.length) return '-';
      const sample = raw.slice(0, 3).map((item) => {
        if (typeof item === 'string' || typeof item === 'number') return String(item);
        if (item && typeof item === 'object') {
          if (loc.isLocaleMap(item)) return loc.resolveAnyString(item);
          return CollectionListUtils.resolveRelationDisplayLabel(item) || CollectionListUtils.firstWords(item);
        }
        return String(item);
      }).filter(Boolean);
      return (sample.join(', ') || '-') + (raw.length > 3 ? '…' : '');
    }
    if (typeof raw === 'object') {
      if (loc.isLocaleMap(raw)) return loc.resolveAnyString(raw) || '-';
      return CollectionListUtils.resolveRelationDisplayLabel(raw) || '-';
    }
    return String(raw);
  }

  /** What a row of a list says, when it has no title or name of its own: its first filled-in text. */
  private static firstWords(row: Record<string, unknown>): string {
    return Object.values(row).map((value) => (typeof value === 'string' ? value.trim() : '')).find(Boolean) ?? '';
  }

  /**
   * Resolves a display label from a relationship field value.
   * 
   * @param value - The relationship field value (can be object, string, number)
   * @returns Human-readable display label
   * 
   * @example
   * const label = CollectionListUtils.resolveRelationDisplayLabel({ title: 'Hello' }); // "Hello"
   * const label2 = CollectionListUtils.resolveRelationDisplayLabel('direct-value'); // "direct-value"
   */
  static resolveRelationDisplayLabel(value: any): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    if (Array.isArray(value)) return '';
    if (typeof value === 'object') {
      // The first part that is plain text or a number — a part that is itself an object is skipped, never printed.
      const part = [value.title, value.name, value.label, value.slug, value.email, value.username, value.id]
        .find((candidate) => (typeof candidate === 'string' && candidate.trim()) || typeof candidate === 'number');
      return part === undefined ? '' : String(part).trim();
    }
    return '';
  }

  /**
   * Resolves a scalar value from a relationship field.
   * 
   * @param value - The relationship field value
   * @returns Scalar value (typically ID or slug)
   * 
   * @example
   * const id = CollectionListUtils.resolveRelationScalar({ id: 123 }); // "123"
   * const slug = CollectionListUtils.resolveRelationScalar({ slug: 'hello' }); // "hello"
   */
  static resolveRelationScalar(value: any): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string' || typeof value === 'number') {
      return String(value).trim();
    }
    if (typeof value === 'boolean') return '';
    if (typeof value === 'object') {
      const part = [value.id, value._id, value.value, value.slug]
        .find((candidate) => (typeof candidate === 'string' && candidate.trim()) || typeof candidate === 'number');
      return part === undefined ? '' : String(part).trim();
    }
    return String(value).trim();
  }

  static resolveRelationTarget(value: any): string {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
    return String(
      value.relationTo ?? value.sourceCollection ?? value.collection ?? value.collectionSlug ?? ''
    ).trim();
  }
}
