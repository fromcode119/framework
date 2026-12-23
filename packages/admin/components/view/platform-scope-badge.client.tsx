import { ReactNode } from 'react';
import { PureReactor } from '@fromcode119/react-class-components';
import { StateBadge } from '@/components/ui/view/state-badge.client';
import { ConsoleMountContext } from '@/components/view/console-mount-context.client';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Beside a page's name on the platform's pages: what is done here is done for every site, although one
 * site stays chosen in the menu. Nothing anywhere else.
 */
export class PlatformScopeBadge extends PureReactor {
  static contextType = ConsoleMountContext.context;
  declare context: string;

  render(): ReactNode {
    if (!AdminPathUtils.isPlatformPage(this.context)) return null;
    return <StateBadge>{AdminI18n.t('shell.site.everySite')}</StateBadge>;
  }
}
