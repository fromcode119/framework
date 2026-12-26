import { ReactNode } from 'react';
import { bound, prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Dialog } from '@/components/ui/view/dialog.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SiteLabelsQuestion } from '@/lib/tenants/site-labels-question';

/**
 * Asked before this installation becomes its own first site, when a plugin keeps records under its own
 * word for "the only site": afterwards the plugin looks for the site's id and shows an empty screen.
 */
export class SiteLabelsDialog extends AdminComponent {
  @prop declare question: SiteLabelsQuestion | null;
  @prop declare busy: boolean;
  @prop declare onAnswer: (choice: string) => void;
  @prop declare onClose: () => void;

  @bound rename(): void { this.onAnswer(SiteLabelsQuestion.RENAME); }
  @bound keep(): void { this.onAnswer(SiteLabelsQuestion.KEEP); }

  render(): ReactNode {
    const question = this.question;
    return (
      <Dialog
        isOpen={question !== null}
        onClose={this.onClose}
        busy={this.busy}
        wide
        title={AdminI18n.t('sites.siteLabelsTitle')}
        description={AdminI18n.t('sites.siteLabelsText', { site: question?.siteId ?? '' })}
        foot={(
          <>
            <Button variant={ButtonVariant.SECONDARY} onClick={this.onClose} disabled={this.busy}>{AdminI18n.t('common.cancel')}</Button>
            <Button variant={ButtonVariant.SECONDARY} onClick={this.keep} disabled={this.busy}>{AdminI18n.t('sites.siteLabelsKeep')}</Button>
            <Button variant={ButtonVariant.PRIMARY} onClick={this.rename} isLoading={this.busy}>{AdminI18n.t('sites.siteLabelsRename')}</Button>
          </>
        )}
      >
        <ul className="fc-sites__labels">
          {(question?.found ?? []).map((label) => (
            <li key={`${label.table}.${label.column}`}>
              <strong>{label.plugin}</strong> <code>{label.table}.{label.column} = {label.value}</code> ({label.rows})
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }
}
