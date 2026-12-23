import { describe, expect, it } from 'vitest';
import { RestWriteRefusal } from '@api/controllers/rest/rest-write-refusal';

/** A database's own words never answer a save: they are for the log. */
describe('RestWriteRefusal', () => {
  const collection: any = { slug: 'courses', fields: [{ name: 'webAddress', label: 'Web address', type: 'text' }] };
  const wrapped = (cause: Record<string, unknown>) => Object.assign(new Error('Failed query: insert into "courses"'), { cause: Object.assign(new Error('raw words'), cause) });
  const answer = (error: any) => RestWriteRefusal.of(error, collection);

  it('names the field another record already holds', () => {
    const { status, body } = answer(wrapped({ code: '23505', detail: 'Key (tenant_id, web_address)=(a, b) already exists.' }));
    expect(status).toBe(409);
    expect(body.errors).toEqual([{ field: 'webAddress', code: 'notUnique', message: '"Web address" is already used by another record' }]);
  });

  it('names a missing value', () => {
    expect(answer(wrapped({ code: '23502', column: 'web_address' }))).toMatchObject({ status: 400, body: { errors: [{ field: 'webAddress', code: 'required' }] } });
  });

  it('says only that the record was not saved for anything else the database refused', () => {
    for (const cause of [{ code: '23505', detail: 'Key (id)=(1) already exists.' }, { code: '22003' }, { code: 'P0001' }]) {
      const { body } = answer(wrapped(cause));
      expect(body.code).toBe('recordNotSaved');
      expect(JSON.stringify(body)).not.toMatch(/raw words|insert into/);
    }
  });

  it('keeps the words of a refusal the platform or a plugin wrote', () => {
    expect(answer(Object.assign(new Error('Paid invoices cannot be changed'), { statusCode: 409 }))).toEqual({ status: 409, body: { error: 'Paid invoices cannot be changed' } });
  });
});
