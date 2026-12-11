import { ReactNode } from 'react';
import { PureReactor, prop, state, bound } from '@fromcode119/react-class-components';
import { Hint } from '@/components/ui/view/hint.client';
import { Label } from '@/components/ui/view/label.client';
import { FileDropzone } from '@/components/ui/view/file-dropzone.client';
import { IntegrationSettingsFileReader } from '@/app/settings/integrations/integration-settings-file-reader';
import { IIntegrationConfigField } from '@/app/settings/integrations/interfaces/integration-config-field.interface';
import { IIntegrationSettingsFile } from '@/app/settings/integrations/interfaces/integration-settings-file.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The drop zone for a provider's own settings file: choosing it fills the fields it holds. */
export class IntegrationSettingsFileInput extends PureReactor {
  declare props: Pick<IntegrationSettingsFileInput, 'settingsFile' | 'fields' | 'onFill'>;

  @prop declare settingsFile: IIntegrationSettingsFile;
  @prop declare fields: IIntegrationConfigField[];
  @prop declare onFill: (values: Record<string, string>) => void;
  @state private chosenFile: File | null = null;
  @state private filled = false;
  @state private failure = '';

  /** The labels of the fields the file fills, as the form names them. */
  private get fieldNames(): string {
    return Object.keys(this.settingsFile.values)
      .map((name) => this.fields.find((field) => field.name === name)?.label || name)
      .join(', ');
  }

  @bound
  private handleFileChosen(file: File | null): void {
    this.chosenFile = file;
    this.filled = false;
    this.failure = '';
    if (!file) return;
    file.text().then(
      (text) => {
        const values = IntegrationSettingsFileReader.read(text, this.settingsFile.values);
        if (!values) {
          this.failure = AdminI18n.t('settings.integrations.settingsFileMissing', { name: file.name, fields: this.fieldNames });
          return;
        }
        this.onFill(values);
        this.filled = true;
      },
      () => { this.failure = AdminI18n.t('settings.integrations.fileReadFailed', { name: file.name }); },
    );
  }

  render(): ReactNode {
    const accept = this.settingsFile.accept;
    return (
      <div className="fc-form-grid__wide fc-field-stack">
        <Label>{this.settingsFile.label}</Label>
        <FileDropzone accept={accept.join(',')} file={this.chosenFile} onSelect={this.handleFileChosen}
          hint={AdminI18n.t('settings.integrations.fileTypes', { types: accept.join(', ') })} />
        {this.failure ? <Hint variant="error">{this.failure}</Hint> : null}
        {this.filled && this.chosenFile ? (
          <Hint variant="success">{AdminI18n.t('settings.integrations.settingsFileFilled', { name: this.chosenFile.name, fields: this.fieldNames })}</Hint>
        ) : null}
      </div>
    );
  }
}
