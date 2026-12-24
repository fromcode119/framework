import { ReactNode } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { ThemeMode } from '@fromcode119/core/client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { MediaRelationField } from '@/components/collection/view/media-relation-field.client';

/** The logo, or the pictures, shown beside the sign-up form. One file is stored as its id, several as a JSON list. */
export class GeneralSignupMediaRow extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare title: string;
  @prop declare description: string;
  @prop declare value: unknown;
  @prop declare hasMany: boolean;
  @prop declare onChange: (value: string) => void;

  @bound
  protected change(value: unknown): void {
    if (Array.isArray(value)) this.onChange(value.length ? JSON.stringify(value) : '');
    else this.onChange(value ? String(value) : '');
  }

  render(): ReactNode {
    return (
      <SettingRow theme={this.theme} title={this.title} description={this.description}>
        <MediaRelationField value={this.value || ''} onChange={this.change} theme={this.theme} hasMany={this.hasMany} wholeImage compact={!this.hasMany} accept="image/*" />
      </SettingRow>
    );
  }
}
