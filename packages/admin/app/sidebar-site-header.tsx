import { ReactNode } from 'react';

import { FrameworkIcons } from '@fromcode119/react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The head of the menu: the site you are on and, beside it, narrowing the menu and the bell. */
export class SidebarSiteHeader extends PureReactor {
  @prop declare isMini?: boolean;
  /** The site switcher. */
  @prop declare children: ReactNode;
  @prop declare onClose?: () => void;
  @prop declare notifications?: ReactNode;
  /** Narrows the menu to its icons. */
  @prop declare onCollapse?: () => void;

  render(): ReactNode {
    if (this.isMini) return <div className="fc-site-switch fc-site-switch--mini">{this.children}</div>;
    return (
      <div className="fc-site-switch">
        {this.children}
        {this.onCollapse ? (
          <button type="button" onClick={this.onCollapse} aria-label={AdminI18n.t('shell.nav.collapse')} title={AdminI18n.t('shell.nav.collapse')} className="fc-nav-brand__tool fc-nav-brand__tool--wide">
            <FrameworkIcons.Menu size={16} />
          </button>
        ) : null}
        {this.notifications}
        <button type="button" onClick={this.onClose} aria-label={AdminI18n.t('common.close')} className="fc-nav-brand__tool fc-nav-brand__tool--narrow">
          <FrameworkIcons.Close size={18} />
        </button>
      </div>
    );
  }
}
