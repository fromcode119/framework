import { describe, expect, it } from 'vitest';
import { CollectionListPageService } from '@/components/collection/list/page-service';
import { FieldDisplayLabel } from '@/lib/collection/field-display-label';

describe('the columns of a list', () => {
  it('name a field the framework adds itself the way the form does, not by its built-in English label', () => {
    const field: any = { name: 'archivedAt', type: 'date', label: 'built-in', extendedBy: 'system' };
    const column = CollectionListPageService.buildAllColumns({ fields: [field] }).find((one) => one.id === 'archivedAt');
    expect(FieldDisplayLabel.of(field)).not.toBe('built-in');
    expect(column.header).toBe(FieldDisplayLabel.of(field));
  });
});
