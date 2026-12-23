import { NamingStrategy } from '@fromcode119/database';
import { EntityFieldErrorCode, ICollection, IEntityFieldValidationError } from '@fromcode119/core';

/**
 * What a failed write answers. A database's own words (a constraint's name, the statement) are for the log:
 * they name columns nobody sees on a form. The answer names the field where the database named one, and says
 * nothing of the rest beyond that the record was not saved.
 */
export class RestWriteRefusal {
  static readonly NOT_SAVED = 'recordNotSaved';

  /** SQLSTATE of the classes a write can end in; a socket's own code (`EPIPE`) is five letters and is not one. */
  private static readonly SQLSTATE = /^(?:[0-9][0-9A-Z]{4}|P0[0-9A-Z]{3}|XX[0-9A-Z]{3})$/;

  static of(error: any, collection: ICollection): { status: number; body: Record<string, unknown> } {
    const source = RestWriteRefusal.databaseError(error);
    if (!source) return { status: error?.statusCode || 500, body: { error: String(error?.message ?? '') } };

    const field = RestWriteRefusal.fieldOf(source, collection);
    const label = field?.label || field?.name;
    if (source.code === '23505') {
      return field
        ? RestWriteRefusal.refused(409, { field: field.name, code: EntityFieldErrorCode.NOT_UNIQUE.value, message: `"${label}" is already used by another record` })
        : { status: 409, body: RestWriteRefusal.notSaved() };
    }
    if (source.code === '23502' && field) {
      return RestWriteRefusal.refused(400, { field: field.name, code: EntityFieldErrorCode.REQUIRED.value, message: `Field "${label}" is required` });
    }
    return { status: error?.statusCode || 500, body: RestWriteRefusal.notSaved() };
  }

  private static databaseError(error: any): any {
    return [error?.cause, error].find((one) => RestWriteRefusal.SQLSTATE.test(String(one?.code ?? ''))) ?? null;
  }

  private static refused(status: number, refusal: IEntityFieldValidationError): { status: number; body: Record<string, unknown> } {
    return { status, body: { error: refusal.message, errors: [refusal] } };
  }

  private static notSaved(): Record<string, unknown> {
    return { error: 'The record could not be saved', code: RestWriteRefusal.NOT_SAVED };
  }

  /** The form's field behind the column the database named: `column`, or the last one of `Key (tenant_id, slug)=(…)`. */
  private static fieldOf(source: any, collection: ICollection): { name: string; label?: string } | null {
    const named = /^Key \((.+?)\)=/.exec(String(source.detail ?? ''))?.[1]?.split(',') ?? [];
    const columns = [source.column, ...named.reverse()].map((one) => String(one ?? '').replace(/"/g, '').trim()).filter(Boolean);
    for (const column of columns) {
      const field = (collection.fields || []).find((one) => one.name === column || NamingStrategy.toSnakeIdentifier(String(one.name)) === column);
      if (field && field.name !== 'id') return { name: String(field.name), label: field.label };
    }
    return null;
  }
}
