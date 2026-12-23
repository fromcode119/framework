import { CollectionEditSubmitError } from '@/components/collection/edit/view/collection-edit-submit-error';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** A refusal the server names by its code reads in the console's language, under the label the form shows. */
describe('CollectionEditPageHandlers submit errors', () => {
  const collection = { fields: [{ name: 'name', label: 'Име' }, { name: 'key', label: 'Ключ' }] };
  const parse = (errors: unknown[]) => CollectionEditSubmitError.parse({ data: { errors } }, collection);

  it('says a required field in the console language, by its shown label', () => {
    const { message, perField } = parse([{ field: 'name', code: 'required', message: 'Field "Name" is required' }]);
    const expected = AdminI18n.t('collection.edit.fieldRequired', { label: 'Име' });
    expect(expected).not.toBe('collection.edit.fieldRequired');
    expect(message).toBe(expected);
    expect(perField).toEqual({ name: [expected] });
  });

  it('keeps the server words for a refusal without a code', () => {
    const { message, perField } = parse([{ field: 'key', message: 'Already taken' }]);
    expect(message).toBe('Already taken');
    expect(perField).toEqual({ key: ['Already taken'] });
  });

  it('says a taken value and a number limit in the console language', () => {
    expect(parse([{ field: 'key', code: 'notUnique', message: 'x' }]).message).toBe(AdminI18n.t('collection.edit.fieldNotUnique', { label: 'Ключ' }));
    expect(parse([{ field: 'key', code: 'aboveMax', vars: { max: 100 }, message: 'x' }]).message).toBe(`Ключ: ${AdminI18n.t('plugins.list.refusal.aboveMax', { max: 100 })}`);
  });

  it('says a record the database did not take was not saved', () => {
    const { message } = CollectionEditSubmitError.parse({ message: 'The record could not be saved', data: { code: 'recordNotSaved' } }, collection);
    expect(message).toBe(AdminI18n.t('collection.edit.recordNotSaved'));
    expect(message).not.toBe('collection.edit.recordNotSaved');
  });
});
