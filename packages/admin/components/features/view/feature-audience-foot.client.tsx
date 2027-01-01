import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The buttons under "who sees this": leave, and save or start. */
export class FeatureAudienceFoot extends PureReactor {
  /** A running comparison has buttons of its own; Save comes back with another choice. */
  @prop declare isRunning: boolean;
  /** Saving starts a comparison, once what it goes by is chosen. */
  @prop declare starts: boolean;
  @prop declare canStart: boolean;
  /** Whether leaving drops a change, which was just asked about. */
  @prop declare asking: boolean;
  @prop declare saving: boolean;
  @prop declare onLeave: () => void;
  @prop declare onSave: () => void;

  render(): ReactNode {
    return (
      <>
        <Button type="button" variant={ButtonVariant.OUTLINE} disabled={this.saving} onClick={this.onLeave}>
          {AdminI18n.t(this.asking ? 'settings.features.discard' : this.isRunning ? 'common.close' : 'common.cancel')}
        </Button>
        {this.isRunning ? null : (
          <Button type="button" variant={ButtonVariant.PRIMARY} isLoading={this.saving} disabled={this.starts && !this.canStart} onClick={this.onSave}>
            {AdminI18n.t(this.starts ? 'settings.features.start' : 'common.save')}
          </Button>
        )}
      </>
    );
  }
}
