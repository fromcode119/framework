import { CoercionUtils } from '@core/utils/coercion-utils';
import { EntityFieldErrorCode } from '@core/enums/entity-field-error-code.enum';
import { IField } from '@core/interfaces/field.interface';
import { IEntityParseResult } from '@core/entity/interfaces/entity-parse-result.interface';

/**
 * Why a number sent for a collection field is refused. It used to be swapped instead: text that is not
 * a number was stored as the default or as 0, and a declared `min`/`max` was never read.
 */
export class EntityNumberRule {
  static refusal(field: IField, value: unknown): IEntityParseResult['errors'][number] | null {
    if (String(field.type) !== 'number' || (field.localized && value && typeof value === 'object')) return null;
    const name = String(field.name);
    const label = field.label || name;
    const refuse = (code: EntityFieldErrorCode, rule: string, vars?: Record<string, number>) =>
      ({ field: name, code: code.value, message: `Field "${label}" ${rule}`, ...(vars ? { vars } : {}) });

    const number = CoercionUtils.toNumber(value, NaN);
    if (Number.isNaN(number)) return refuse(EntityFieldErrorCode.NOT_A_NUMBER, 'must be a number');
    const { min, max } = field as { min?: number; max?: number };
    if (min !== undefined && number < min) return refuse(EntityFieldErrorCode.BELOW_MIN, `must be at least ${min}`, { min });
    if (max !== undefined && number > max) return refuse(EntityFieldErrorCode.ABOVE_MAX, `must be at most ${max}`, { max });
    return null;
  }
}
