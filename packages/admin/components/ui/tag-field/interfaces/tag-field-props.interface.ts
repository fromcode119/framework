import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { ThemeMode } from '@fromcode119/core/client';
import { ITagOption } from '@/components/ui/tag-field/interfaces/tag-option.interface';

export interface ITagFieldProps {
  value: string[] | string;
  onChange: (value: string[] | string) => void;
  placeholder?: string;
  suggestionsLabel?: string;
  theme?: ThemeMode;
  collectionSlug?: string;
  fieldName?: string;
  /** The field's translated label, used in the placeholder. */
  fieldLabel?: string;
  sourceCollection?: string; // If we want to fetch suggestions from another collection
  sourceField?: string;      // The field in the other collection to suggest from
  /** The source record's field whose value is stored. Left out, a source record is stored by its id, as a relationship is. */
  storedField?: string;
  /** The values the field declares, by name: suggested on focus and shown by that name, never by the stored key. */
  options?: ITagOption[];
  hasMany?: boolean;         // Default true, if false it acts as a single select
  allowCreate?: boolean;     // Whether to allow creating new entries in the source collection
  size?: FieldSize;
  apiOverrides?: {
    search?: string;
    suggest?: string;
    create?: string;
  };
}
