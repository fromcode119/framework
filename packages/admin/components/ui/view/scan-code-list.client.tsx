import type { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The codes under the scan dialog's picture: either what a several-codes scan has collected, each with
 * Remove, or the codes of one photo to choose from, each with Use.
 */
export class ScanCodeList extends PureReactor {
  @prop declare codes: string[];
  /** The codes are to choose one from, not a collection. */
  @prop declare picking: boolean;
  @prop declare onUse: (code: string) => void;
  @prop declare onRemove: (index: number) => void;

  render(): ReactNode {
    if (!this.codes.length) return null;
    const name = AdminClass.of('scan');
    return (
      <div className={`${name}__codes`}>
        <span className={`${name}__codes-head`}>{AdminI18n.t(this.picking ? 'ui.scan.pick' : 'ui.scan.read', { count: this.codes.length })}</span>
        {this.codes.map((code, index) => (
          <div key={`${code}-${index}`} className={`${name}__code`}>
            <span className={`${name}__code-text`}>{code}</span>
            {this.picking
              ? <Button variant={ButtonVariant.GHOST} type="button" onClick={() => this.onUse(code)}>{AdminI18n.t('ui.scan.use')}</Button>
              : <Button variant={ButtonVariant.GHOST} type="button" onClick={() => this.onRemove(index)}>{AdminI18n.t('ui.scan.remove')}</Button>}
          </div>
        ))}
      </div>
    );
  }
}
