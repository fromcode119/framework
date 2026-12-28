import { ChangeEvent, ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { Input } from '@/components/ui/view/input.client';
import { SiteFormValues } from '@/app/sites/site-form-values';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Where visitors reach a site that is shown under a path of another site (`example.com/de`). */
export class SitePublicAddressField extends PureReactor {
  @prop declare values: SiteFormValues;
  @prop declare onChange: (patch: Partial<SiteFormValues>) => void;

  @bound private onAddress(e: ChangeEvent<HTMLInputElement>): void {
    this.onChange({ publicAddress: e.target.value });
  }

  /** With no host of its own the site is reached here alone, and the field says so. */
  private get hint(): string {
    const host = this.values.primaryHost.trim();
    if (!host && this.values.publicAddress.trim()) return AdminI18n.t('sites.publicAddressOnly');
    return AdminI18n.t('sites.publicAddressHint', { host: host || AdminI18n.t('sites.slugExample') });
  }

  render(): ReactNode {
    return (
      <div className="fc-site-form__block">
        <Input
          label={AdminI18n.t('sites.publicAddress')}
          value={this.values.publicAddress}
          onChange={this.onAddress}
          placeholder="example.com/de"
          spellCheck={false}
          autoCapitalize="off"
        />
        <p className="fc-site-form__hint">{this.hint}</p>
      </div>
    );
  }
}
