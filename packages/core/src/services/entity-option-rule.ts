import { EntityFieldErrorCode } from '@core/enums/entity-field-error-code.enum';
import { IField } from '@core/interfaces/field.interface';
import { IEntityParseResult } from '@core/entity/interfaces/entity-parse-result.interface';

/**
 * Why a value sent for a `select` field is refused: it is none of the declared options. It used to be
 * stored as sent, so a misspelled value looked saved and nothing that reads the field recognised it.
 */
export class EntityOptionRule {
  static refusal(field: IField, value: unknown): IEntityParseResult['errors'][number] | null {
    if (String(field.type) !== 'select' || (field.localized && value && typeof value === 'object')) return null;
    const options = field.options ?? [];
    // A field drawn by its own component may declare only a placeholder; the component supplies the choices.
    if (!options.length || (options.length < 2 && (field.admin as { component?: unknown } | undefined)?.component)) return null;
    const allowed = new Set(options.map((option) => String(option.value)));
    const sent = Array.isArray(value) ? value : [value];
    if (sent.every((entry) => allowed.has(String(entry)))) return null;
    const name = String(field.name);
    return { field: name, code: EntityFieldErrorCode.NOT_AN_OPTION.value, message: `Field "${field.label || name}" must be one of its options` };
  }
}
