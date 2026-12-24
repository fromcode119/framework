import { IBuildSourceFormValues } from '@/app/sources/interfaces/build-source-form-values.interface';
import { SourceEditorMode } from '@/app/sources/enums/source-editor-mode.enum';

export interface IBuildSourceFormProps {
  build: any | null;
  mode: SourceEditorMode;
  /** A token for every source is stored, so this one may leave its own blank. */
  sharedToken: boolean;
  onSubmit: (values: IBuildSourceFormValues) => void;
}
